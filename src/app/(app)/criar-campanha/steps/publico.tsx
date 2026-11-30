"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Tooltip } from "@base-ui/react/tooltip";
import { Activity, Loader2, TriangleAlert, UsersRound, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Facebook } from "@/components/app/facebook-icon";
import { Select } from "@/components/app/select";
import { IconBan, IconBuilding, IconBulb, IconChecks, IconChevronDown, IconDeviceDesktop, IconDeviceFloppy, IconDeviceMobile, IconInfoCircle, IconLanguage, IconMapPin, IconMessageCircle, IconPlus, IconRefresh, IconSettings, IconSparkles, IconTargetArrow, IconUserMinus, IconUserPlus, IconUsers, IconWifi } from "@/components/icons/tabler";
import { Button, buttonVariants } from "@/components/ui/button";
import { buildTargeting, type Geo, type TForm } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { paraForm } from "@/lib/publicos";
import { cn } from "@/lib/utils";
import { listAudiences, searchBehaviors, searchGeo, searchInterests, searchLocales, sugerirDsa, type Found } from "../actions";
import type { Draft, StepProps } from "../types";
import { Box } from "./c3";
import { salvarPresetSegmentacao } from "./preset-actions";
import { Ajuda, azul, Balao, Caixa, Chave, Escolher, Fichas, Info, mini, neutra, Recolhivel, tabler, Titulo, type Opcao } from "./publico-ui";
import { field, Section } from "./ui";

// posicionamentos manuais: posições de cada plataforma na ordem da referência (chaves de *_positions da Meta); `true` = desabilitada
type Plataforma = "facebook" | "instagram" | "audience_network" | "messenger";
type Posicoes = Partial<Record<Plataforma, string[]>>;
const Instagram = ({ className }: { className?: string }) => <svg {...tabler} className={className}><path d="M4 8a4 4 0 0 1 4 -4h8a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h-8a4 4 0 0 1 -4 -4z" /><path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" /><path d="M16.5 7.5v.01" /></svg>;
// world do tabler da referência (mesmo desenho do "mundo" de anuncios.tsx)
const Mundo = ({ className }: { className?: string }) => <svg {...tabler} className={className}><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M3.6 9h16.8" /><path d="M3.6 15h16.8" /><path d="M11.5 3a17 17 0 0 0 0 18" /><path d="M12.5 3a17 17 0 0 1 0 18" /></svg>;
const PLATAFORMAS: { id: Plataforma; nome: string; Icone: React.ComponentType<{ className?: string }>; sub?: string; pos: [string, string, boolean?][] }[] = [
  { id: "facebook", nome: "Facebook", Icone: Facebook, pos: [["feed", "Feed"], ["profile_feed", "Feed do Perfil"], ["marketplace", "Marketplace"], ["right_hand_column", "Coluna Direita"], ["video_feeds", "Feeds de Vídeo", true], ["story", "Stories"], ["facebook_reels", "Facebook Reels"], ["instream_video", "In-stream para Reels"], ["facebook_reels_overlay", "Anúncios no Facebook Reels"], ["search", "Resultados de Pesquisa"], ["notification", "Notificações"]] },
  { id: "instagram", nome: "Instagram", Icone: Instagram, pos: [["stream", "Instagram Feed"], ["profile_feed", "Feed do Perfil"], ["story", "Instagram Stories"], ["reels", "Instagram Reels"], ["profile_reels", "Reels do Perfil"], ["ig_search", "Pesquisa"]] },
  { id: "audience_network", nome: "Audience Network", Icone: Mundo, sub: "Anúncios em apps e sites parceiros", pos: [["classic", "Nativo, Banner e Intersticial", true], ["rewarded_video", "Vídeo com Recompensa", true], ["instream_video", "Vídeos In-stream", true]] },
  { id: "messenger", nome: "Messenger", Icone: IconMessageCircle, pos: [["messenger_home", "Caixa de Entrada", true], ["sponsored_messages", "Mensagens Patrocinadas", true], ["story", "Stories", true]] }, // a Meta tirou messenger_home e story do Messenger (OCC 2025 e v26.0)
];
const livres = (p: Plataforma) => PLATAFORMAS.find((x) => x.id === p)!.pos.filter((x) => !x[2]).map((x) => x[0]);
// Configurações Rápidas: cada uma troca a seleção inteira (o "Feed" em Stories e Reels é como na referência)
const RAPIDAS: [string, Posicoes][] = [
  ["Selecionar Tudo", Object.fromEntries(PLATAFORMAS.map((p) => [p.id, livres(p.id)]))],
  ["Apenas Feeds", { facebook: ["feed", "profile_feed", "marketplace", "right_hand_column"], instagram: ["stream", "profile_feed"] }],
  ["Stories e Reels", { facebook: ["feed", "story", "facebook_reels", "facebook_reels_overlay"], instagram: ["story", "reels", "profile_reels"] }],
  ["Apenas Instagram", { instagram: livres("instagram") }],
  ["Apenas Facebook", { facebook: livres("facebook").filter((k) => k !== "notification") }],
];
const DEVICES = [["mobile", "Dispositivos Móveis", IconDeviceMobile], ["desktop", "Desktop", IconDeviceDesktop]] as const;
const GENEROS = [["all", "Todos"], ["1", "Masculino"], ["2", "Feminino"]] as const;
type AudField = "customAudienceIds" | "excludedAudienceIds";
const IDADES = Array.from({ length: 48 }, (_, i) => i + 18); // 18 a 65, como na referência
// sem texto, "+ Adicionar localização" mostra os países populares; o subtítulo de cada item traz o tipo
const POPULARES = [["BR", "Brazil"], ["US", "United States"], ["PT", "Portugal"], ["AR", "Argentina"], ["MX", "Mexico"]] as const;
const TIPO: Record<string, string> = { country: "🌍 País", region: "📍 Estado/Região", city: "🏙️ Cidade" };
const NOME: Record<Geo["type"], string> = { country: "País", region: "Estado/Região", city: "Cidade", country_group: "Continente/Grupo", neighborhood: "Bairro" };
const ICONE: Record<Geo["type"], React.ComponentType<{ className?: string }>> = { country: Mundo, region: IconMapPin, city: IconBuilding, country_group: Mundo, neighborhood: IconMapPin };
// continentes e grupos de países da Meta (geo_locations.country_groups), na ordem da referência; ficam no topo da lista sem texto
const GRUPOS = [["worldwide", "No mundo todo"], ["africa", "África"], ["asia", "Ásia"], ["europe", "Europa"], ["north_america", "América do Norte"], ["south_america", "América do Sul"], ["oceania", "Oceania"], ["caribbean", "Caribe"], ["central_america", "América Central"], ["mercosur", "Mercosul"], ["nafta", "NAFTA"], ["eea", "Espaço Econômico Europeu (EEE)"], ["gcc", "Conselho de Cooperação do Golfo (CCG)"], ["emerging_markets", "Mercados Emergentes"]] as const;
const mundo = (g: Geo) => g.type === "country_group" && g.key === "worldwide";
// botão de largura total (32px) que abre a busca de interesses; texto à esquerda, depois do + com mr-2; hover com texto branco e
// fundo trocando na hora; no foco a borda não muda, só o anel
const grande = "flex h-8 w-full cursor-pointer items-center justify-start gap-1.5 rounded-[8px] border border-input bg-input/30 px-2.5 text-sm font-medium shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";
const ORDEM_GEO: Record<Geo["type"], number> = { country_group: -1, country: 0, region: 1, city: 2, neighborhood: 3 };
const selo = <span className="inline-flex items-center rounded-full border border-blue-800 bg-blue-900/40 px-2 py-0.5 text-xs font-normal text-blue-300">Sua sugestão</span>;
// subtype vem de listAudiences (LOOKALIKE = semelhante); sem ele tudo fica em Públicos Personalizados
const semelhante = (x: Found) => x.subtype === "LOOKALIKE";

// idade em lista de 96px; "65+" só na máxima; a lista começa em `min` (a máxima começa na mínima); um valor antigo abaixo de 18 continua visível
function Idade({ label, value, min = 18, max = 65, mais, disabled, on }: { label: string; value: number; min?: number; max?: number; mais?: boolean; disabled?: boolean; on: (v: number) => void }) {
  const lista = IDADES.filter((a) => (a >= min && a <= max) || a === value);
  if (value < 18) lista.unshift(value);
  return (
    <Select aria-label={label} disabled={disabled} className={`${field} w-[96px] font-medium text-foreground`} value={value} onChange={(e) => on(Number(e.target.value))}>
      {lista.map((a) => <option key={a} value={a}>{mais && a === 65 ? "65+" : String(a)}</option>)}
    </Select>
  );
}

// linha "Usar como sugestão": a linha inteira liga e desliga; a Chave não recebe classe, então o azul-600 vem do seletor do pai
function Sugestao({ on, texto, onChange }: { on: boolean; texto: string; onChange: (v: boolean) => void }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-[10px] p-2.5 transition-colors", on ? "bg-blue-950/20" : "hover:bg-accent/50")}>
      <span className="mt-0.5 flex [&>[aria-checked=true]]:bg-blue-600"><Chave on={on} onChange={onChange} label="Usar como sugestão" /></span>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-sm font-medium">Usar como sugestão</span>
        <span className="min-w-56 flex-1 text-xs text-muted-foreground">{texto}</span>
      </span>
    </label>
  );
}

// dica do Advantage+ à esquerda da chave, como na referência (o Balao só abre em cima)
function DicaAdvantage({ children }: { children: React.ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={0} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="left" sideOffset={10} className="z-[80]">
          <Tooltip.Popup className="max-w-[280px] origin-[var(--transform-origin)] rounded-[8px] bg-foreground px-3 py-1.5 text-background transition-[opacity,scale,translate] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:translate-x-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <p className="text-sm"><strong>Advantage+ Audience</strong> usa IA para expandir seu público além das configurações definidas.</p>
            <Tooltip.Arrow className="-right-1 size-2.5 rotate-45 rounded-[2px] bg-foreground" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function PublicoSections({ cfg, set, ui, setUI, lk }: StepProps) {
  const accounts = cfg.accounts ?? [];
  const first = accounts[0]?.adAccountId ?? "";
  const t = ui.tform;
  const edit = (p: Partial<TForm>) => {
    const next = { ...t, ...p };
    setUI({ tform: next, customTargeting: undefined });
    set({ targeting: buildTargeting(next) });
  };
  const geoOf = (f: Found): Geo | null => {
    const [type, key] = f.key.split(":");
    return type === "country" || type === "region" || type === "city" || type === "country_group" || type === "neighborhood" ? { type, key, name: f.name, ...(f.country ? { country: f.country } : {}) } : null;
  };
  const addGeo = (field: "geo" | "excludedGeo") => (f: Found) => {
    const g = geoOf(f);
    const list = t[field] ?? [];
    if (!g || list.some((x) => x.key === g.key && x.type === g.type)) return;
    // como na referência: "No mundo todo" substitui o resto e qualquer outro local tira o "No mundo todo"
    if (mundo(g)) return edit({ [field]: [g] });
    const base = list.filter((x) => !mundo(x));
    // país que contém um estado/cidade já escolhido: a Meta não aceita os dois juntos (aviso da referência)
    const dentro = g.type === "country" ? base.filter((x) => x.type !== "country" && x.country === g.key) : [];
    if (dentro.length) {
      const nomes = dentro.map((x) => x.name).join(", ");
      return void toast.warning(`${g.name} inclui ${nomes}, que já está no público. A Meta não aceita os dois juntos: remova ${nomes} antes de adicionar ${g.name}.`);
    }
    // grupo junto com país: a Meta soma os dois (aviso da referência)
    const grupo = g.type === "country_group" ? g : g.type === "country" ? base.find((x) => x.type === "country_group") : undefined;
    const pais = g.type === "country" ? g : g.type === "country_group" ? base.find((x) => x.type === "country") : undefined;
    if (grupo && pais) toast.info(`Agora o público tem ${grupo.name} e também ${pais.name}. Remova o que não quiser.`);
    edit({ [field]: [...base, g] });
  };
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });

  // públicos personalizados de cada conta, carregados sob demanda
  const [aud, setAud] = useState<Record<string, Found[] | string>>({});
  const carregarAud = async (id: string) => {
    const r = await listAudiences(id);
    setAud((x) => ({ ...x, [id]: r.ok ? r.results : r.error }));
  };

  // lista completa de idiomas da conta, pedida ao montar o passo (e ao trocar a conta) para já estar pronta ao abrir;
  // sem ela (falha), a lista continua buscando na Meta com 2+ letras
  const [idiomasConta, setIdiomasConta] = useState<Record<string, Found[]>>({});
  useEffect(() => {
    if (first) searchLocales(first, "").then((r) => { if (r.ok) setIdiomasConta((x) => ({ ...x, [first]: r.results })); }, () => {});
  }, [first]);
  const todosIdiomas = idiomasConta[first];

  // UE (DSA): a sugestão da Meta preenche o anunciante sozinha se estiver vazio; um valor vale como beneficiário e pagador
  const eu = targetsEU(cfg.targeting);
  const dsa = cfg.dsa ?? { beneficiary: "", payor: "" };
  const setDsa = (v: string) => set({ dsa: { beneficiary: v, payor: v } });
  const [dsaSug, setDsaSug] = useState<{ conta: string; value?: string; error?: string } | null>(null);
  const preencherDsa = useEffectEvent((v: string) => { if (!cfg.dsa?.beneficiary?.trim()) setDsa(v); });
  useEffect(() => {
    if (!eu || !first || dsaSug?.conta === first) return;
    let vivo = true;
    sugerirDsa(first).then(
      (r) => {
        if (!vivo) return;
        setDsaSug(r.ok ? { conta: first, value: r.value } : { conta: first, error: r.error });
        if (r.ok) preencherDsa(r.value);
      },
      () => vivo && setDsaSug({ conta: first, error: "Falha ao buscar a sugestão da Meta; preencha à mão." }),
    );
    return () => { vivo = false; };
  }, [eu, first, dsaSug?.conta]);

  // `positions` presente = manual (mesmo vazio, que mostra o erro); ausente com `platforms` = rascunho antigo, com todas as posições livres delas
  const posicoes = t.positions;
  const auto = !posicoes && t.platforms.length === 0;
  const marcadas = (p: Plataforma) => (posicoes ? posicoes[p] ?? [] : t.platforms.includes(p) ? livres(p) : []);
  // recém-desligado (nada tocado ainda): os 4 cartões nascem azuis, como na referência; depois só fica azul quem tem posição marcada
  const fresco = !!posicoes && !Object.keys(posicoes).length;
  const setPosicoes = (v: Posicoes) => edit({ platforms: PLATAFORMAS.map((p) => p.id).filter((p) => v[p]?.length), positions: v });
  const devices = t.devices?.length ? t.devices : (["mobile", "desktop"] as const);
  const toggleDevice = (d: "mobile" | "desktop", on: boolean) => {
    const next = on ? [...new Set([...devices, d])] : devices.filter((x) => x !== d);
    if (next.length) edit({ devices: next.length === 2 ? undefined : [...next] }); // o último não desmarca, como na referência
  };

  // grupos, depois países, estados e cidades, como na referência; o globo do grupo fica branco (ficha azul)
  const geoItems = (l: Geo[], excluido?: boolean) => [...l].sort((a, b) => ORDEM_GEO[a.type] - ORDEM_GEO[b.type]).map((g) => { const I = excluido ? IconBan : ICONE[g.type]; return { k: g.type + g.key, l: g.name, icon: <I className={cn("mr-1 size-3 shrink-0", !excluido && g.type !== "country_group" && "text-muted-foreground")} /> }; });
  const exGeo = t.excludedGeo ?? [];
  const exInt = t.excludedInterests ?? [];
  const comps = t.behaviors ?? [];
  const exComp = t.excludedBehaviors ?? [];
  const locales = t.locales ?? [];
  const [exGeoOpen, setExGeoOpen] = useState(false);
  const [exIntOpen, setExIntOpen] = useState(false);
  const [advOpen, setAdvOpen] = useState(true);
  // "Limitar ainda mais o alcance" (só com Advantage+): uma lista só, com idade e gênero como sugestão ou limite
  const [limitar, setLimitar] = useState(false);
  const [generoSug, setGeneroSug] = useState(true);
  const sugMin = Math.max(18, t.ageRange?.[0] ?? t.ageMin);
  const sugMax = Math.max(sugMin, t.ageRange?.[1] ?? t.ageMax);
  const sugIdade = !!t.ageRange; // sem faixa sugerida a idade vale como limite: mínima até 25 e máxima 65+
  const audProps = { accounts, lk, aud, load: carregarAud, patch: patchAcc };

  // como na referência: ligar leva a faixa escolhida para a Faixa Etária Sugerida; desligar traz a sugerida de volta como mínima/máxima
  const semAdvantage: Partial<TForm> = { advantage: false, ageMin: t.ageRange?.[0] ?? t.ageMin, ageMax: t.ageRange?.[1] ?? t.ageMax, ageRange: undefined };
  // com Advantage+ a Meta mostra o anúncio aos dois gêneros: travar um gênero só desligando o Advantage+ (como na referência)
  const travarGenero = (gender: TForm["gender"]) => {
    const comFaixa = !!t.ageRange && (t.ageRange[0] > t.ageMin || t.ageRange[1] < 65);
    edit({ ...semAdvantage, gender });
    setGeneroSug(true);
    toast.warning("Desligamos o Advantage+", { duration: 10_000, description: `Com ele ligado, a Meta mostra o anúncio para homens e mulheres, mesmo se você escolher só um gênero. Para travar o gênero, ele precisa ficar desligado. Sem ele, cada conjunto aceita no máximo 50 anúncios${comFaixa ? ", e a faixa de idade sugerida sai: vale a idade que você escolheu." : "."}` });
  };

  // busca de interesses (340px) com as abas Interesses | Comportamentos; trocar de aba limpa a busca (chave do Escolher)
  const [aba, setAba] = useState<"interesses" | "comportamentos">("interesses");
  const abas = (
    <div role="tablist" aria-label="Tipo de segmentação" className="flex border-b border-border">
      {([["interesses", "Interesses", "border-primary text-primary"], ["comportamentos", "Comportamentos", "border-purple-500 text-purple-600"]] as const).map(([v, l, ativa]) => (
        <button key={v} type="button" role="tab" aria-selected={aba === v} onClick={() => setAba(v)} className={cn("h-[34px] flex-1 border-b-2 text-xs font-medium transition-colors", aba === v ? ativa : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</button>
      ))}
    </div>
  );
  // `excluir`: listas de exclusão; a aba decide se vai para interesses ou comportamentos
  const segmentacao = (excluir?: boolean) => {
    const comp = aba === "comportamentos";
    const campo = comp ? (excluir ? "excludedBehaviors" : "behaviors") : excluir ? "excludedInterests" : "interests";
    const lista = t[campo] ?? [];
    return {
      topo: abas, chave: aba, width: 340, busca: comp ? "Buscar comportamentos..." : "Buscar interesses...", resultados: comp ? "Comportamentos" : "Interesses", negrito: true,
      run: (q: string) => (comp ? searchBehaviors : searchInterests)(first, q),
      mapa: (f: Found): Opcao => ({ value: f.key, label: f.name, sub: f.detail, on: lista.some((i) => i.id === f.key), f }),
      onPick: (o: Opcao) => { if (o.f && !lista.some((i) => i.id === o.f!.key)) edit({ [campo]: [...lista, { id: o.f.key, name: o.f.name }] }); },
    };
  };
  const icInteresse = <IconBulb className="size-3 shrink-0" />, icComp = <Activity className="size-3 shrink-0" />;

  const locais = (
    <Box className={cn("space-y-2", neutra)}>
      <Titulo icon={Mundo}>Localizações<Info ajuda rotulo="Localizações" text="Busque países, estados ou cidades. Digite pelo menos 2 caracteres para buscar." /></Titulo>
      <div className="flex flex-wrap gap-2">
        <Fichas className="contents" tom="grupo" items={geoItems(t.geo.filter((g) => g.type === "country_group"))} onRemove={(k) => edit({ geo: t.geo.filter((g) => g.type + g.key !== k) })} />
        <Fichas className="contents" items={geoItems(t.geo.filter((g) => g.type !== "country_group"))} onRemove={(k) => edit({ geo: t.geo.filter((g) => g.type + g.key !== k) })} />
        <Local lista={t.geo} first={first} onPick={addGeo("geo")} className={cn(mini, "border-dashed text-primary")}><IconPlus />Adicionar localização</Local>
      </div>
      {t.geo.length > 0 && (t.geo.every(mundo)
        ? <p className="flex items-center gap-1 text-xs text-primary"><Mundo className="size-3" />Alcançando o mundo todo</p>
        : <p className="text-xs text-muted-foreground"><Mundo className="inline size-3" /> País • <IconMapPin className="inline size-3" /> Estado • <IconBuilding className="inline size-3" /> Cidade</p>)}
    </Box>
  );
  const faixa = (
    <Box className={cn("space-y-2", neutra)}>
      <Titulo icon={IconUsers}>Faixa Etária</Titulo>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-2"><span className="w-12 text-xs font-medium text-muted-foreground">Mínima</span><Idade label="Idade mínima" value={t.ageMin} max={t.advantage ? 25 : 65} on={(v) => edit({ ageMin: v, ...(t.ageMax < v ? { ageMax: v } : {}), ...(t.advantage && t.ageRange && t.ageRange[0] < v ? { ageRange: [v, Math.max(v, t.ageRange[1])] as [number, number] } : {}) })} /></span>
        {/* sem Advantage+ a máxima é limite de verdade: fica aqui em Controles, não em Sugestões */}
        {!t.advantage && (
          <>
            <span className="text-muted-foreground">—</span>
            <span className="flex items-center gap-2"><span className="w-12 text-xs font-medium text-muted-foreground">Máxima</span><Idade mais label="Idade máxima" value={t.ageMax} min={t.ageMin} on={(v) => edit({ ageMax: v, ...(v < t.ageMin ? { ageMin: v } : {}) })} /></span>
          </>
        )}
      </div>
    </Box>
  );
  const botoesGenero = (pick: (v: TForm["gender"]) => void) => (
    <div role="radiogroup" aria-label="Gênero" className="flex gap-2">
      {GENEROS.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={t.gender === v} onClick={() => pick(v)} className={cn("min-h-8 min-w-0 flex-1 cursor-pointer whitespace-normal rounded-[8px] px-3 py-1.5 text-sm font-medium leading-tight outline-none transition-all duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50", t.gender === v ? "bg-primary text-white shadow-sm hover:bg-primary/90" : "border border-input bg-input/30 shadow-xs hover:bg-input/50")}>{l}</button>
      ))}
    </div>
  );
  const genero = (tom: string) => (
    <Box className={cn("space-y-2", tom)}>
      <Titulo icon={IconUsers}>Gênero</Titulo>
      {botoesGenero((v) => edit({ gender: v }))}
    </Box>
  );
  const idiomas = (dica: boolean) => {
    const op = (f: Found): Opcao => ({ value: f.key, label: f.name, on: locales.some((l) => String(l.id) === f.key), f });
    return (
      <Box className={cn("space-y-2", neutra)}>
        <Titulo icon={IconLanguage}>Idiomas{dica && <Info span text="Selecione idiomas específicos para atingir usuários que usam o Facebook nesses idiomas. Deixe vazio para todos os idiomas." />}</Titulo>
        <div className="flex flex-wrap gap-2">
          <Fichas className="contents" items={locales.map((l) => ({ k: String(l.id), l: l.name }))} onRemove={(k) => edit({ locales: locales.filter((l) => String(l.id) !== k) })} />
          <Escolher label="Adicionar idioma" className={cn(mini, "border-dashed text-primary")} width={280} busca="Buscar idioma..." vazio="Nenhum idioma encontrado."
            {...(todosIdiomas?.length ? { grupos: [{ items: todosIdiomas.map(op) }] } : { run: (q: string) => searchLocales(first, q), mapa: op })}
            onPick={(o) => !locales.some((l) => String(l.id) === o.value) && edit({ locales: [...locales, { id: Number(o.value), name: o.label }] })}>
            <IconPlus />Adicionar
          </Escolher>
        </div>
      </Box>
    );
  };
  const anunciante = eu && (
    <div className="space-y-3 rounded-[10px] border border-amber-400/30 bg-amber-400/10 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <TriangleAlert className="size-4 shrink-0 text-amber-400" />
        <span className="text-[14px] font-medium">Anunciante (obrigatório pra anúncios na Europa)</span>
        <Info ajuda rotulo="Anunciante" text="O Facebook exige saber quem está anunciando sempre que o público inclui a Europa. Coloque o nome real da pessoa ou marca. Esse valor vai como beneficiário e pagador no anúncio (Digital Services Act)." />
        {!!dsaSug?.value && dsa.beneficiary === dsaSug.value && <span className="ml-auto rounded-full border border-amber-400/40 bg-background px-2 py-0.5 text-[10px] font-normal text-amber-400">preenchido automaticamente</span>}
      </div>
      {dsaSug?.value && (
        <Select aria-label="Sugestão da Meta para o anunciante" className={`${field} w-full`} value={dsa.beneficiary} onChange={(e) => setDsa(e.target.value)}>
          <option value="">Escolha um nome que o Facebook já conhece desta conta</option>
          <option value={dsaSug.value}><span className="flex items-center gap-2">{dsaSug.value}<span className="rounded-full border border-amber-400/40 bg-background px-2 py-0.5 text-[10px] font-normal text-amber-400">recomendado</span></span></option>
        </Select>
      )}
      <input maxLength={100} aria-label="Anunciante" placeholder="Digite o nome da empresa, marca ou pessoa anunciante" className={`${field} w-full`} value={dsa.beneficiary} onChange={(e) => setDsa(e.target.value)} />
      {!dsa.beneficiary.trim() && <p className="text-xs text-amber-400">Sem esse nome, o Facebook rejeita o conjunto de anúncios com erro &quot;Nenhum anunciante indicado&quot;.</p>}
      {dsaSug?.error && <p className="text-xs text-muted-foreground">{dsaSug.error}</p>}
    </div>
  );
  // o botão vira a caixa "Excluir Localizações" com a busca já aberta; Escape sem escolher volta ao botão
  const excluirLocal = (dica: boolean) => exGeoOpen || exGeo.length > 0 ? (
    <div className="space-y-2 rounded-[10px] bg-destructive/5 p-3">
      <Titulo icon={IconBan} iconClassName="text-destructive">Excluir Localizações{dica && <Info ajuda rotulo="Excluir Localizações" text="Exclua países, estados ou cidades onde você NÃO quer exibir seus anúncios." />}</Titulo>
      <div className="flex flex-wrap gap-2">
        {/* removendo a última exclusão a caixa some e volta o botão */}
        <Fichas className="contents" tom="exclusaoLocal" prefixo="Remover exclusão de" items={geoItems(exGeo, true)} onRemove={(k) => { const resto = exGeo.filter((g) => g.type + g.key !== k); edit({ excludedGeo: resto }); if (!resto.length) setExGeoOpen(false); }} />
        <Local excluir lista={exGeo} first={first} defaultOpen={!exGeo.length} onPick={addGeo("excludedGeo")} onClose={(escolheu) => { if (!escolheu && !exGeo.length) setExGeoOpen(false); }} className={cn(mini, "h-6 text-destructive")}><IconPlus />Excluir localização</Local>
      </div>
    </div>
  ) : (
    <div><button type="button" onClick={() => setExGeoOpen(true)} className={cn(mini, "text-destructive")}><IconBan />Excluir localização</button></div>
  );
  const interesses = (tom: string) => (
    <Box className={cn("space-y-2", tom)}>
      {(t.interests.length > 0 || comps.length > 0) && (
        <div className="flex flex-wrap gap-2">
          <Fichas className="contents" tom="azul" items={t.interests.map((i) => ({ k: i.id, l: i.name, icon: icInteresse }))} onRemove={(k) => edit({ interests: t.interests.filter((i) => i.id !== k) })} />
          <Fichas className="contents" tom="roxo" items={comps.map((i) => ({ k: i.id, l: i.name, icon: icComp }))} onRemove={(k) => edit({ behaviors: comps.filter((i) => i.id !== k) })} />
        </div>
      )}
      <Escolher {...segmentacao()} className={grande}><IconPlus className="mr-2 size-4" />Adicionar interesse ou comportamento</Escolher>
    </Box>
  );
  // o link vira a caixa tracejada "Excluir Segmentação", que não fecha
  const excluirInteresses = exIntOpen || exInt.length > 0 || exComp.length > 0 ? (
    <div className="space-y-2 rounded-[10px] border border-dashed border-red-800/30 bg-red-900/10 p-3">
      <Titulo icon={IconBan} iconClassName="text-destructive" className="text-xs text-destructive">Excluir Segmentação</Titulo>
      {(exInt.length > 0 || exComp.length > 0) && (
        <div className="flex flex-wrap gap-2">
          <Fichas className="contents" tom="exclusao" prefixo="Remover exclusão de" items={exInt.map((i) => ({ k: i.id, l: i.name, icon: icInteresse }))} onRemove={(k) => edit({ excludedInterests: exInt.filter((i) => i.id !== k) })} />
          <Fichas className="contents" tom="exclusao" prefixo="Remover exclusão de" items={exComp.map((i) => ({ k: i.id, l: i.name, icon: icComp }))} onRemove={(k) => edit({ excludedBehaviors: exComp.filter((i) => i.id !== k) })} />
        </div>
      )}
      <Escolher {...segmentacao(true)} className={cn(grande, "text-destructive")}><IconPlus className="mr-2 size-4" />Adicionar exclusão</Escolher>
    </div>
  ) : (
    <button type="button" onClick={() => setExIntOpen(true)} className="flex items-center gap-1 px-3 text-xs text-muted-foreground transition-colors hover:text-destructive"><IconBan className="size-3" />Excluir interesses ou comportamentos</button>
  );
  const incluirInfo = "Com o Advantage+ ligado, a Meta usa estes públicos como sugestão e também alcança pessoas fora deles quando for provável melhorar a performance.";

  // modo "Limitar ainda mais": a caixa azul com "Sua sugestão" vira neutra quando a chave desliga (idade/gênero passam a ser limite)
  const faixaLimite = (
    <Box className={cn("space-y-3", sugIdade ? azul : neutra)}>
      <Titulo icon={IconUsers}>Faixa Etária{sugIdade && selo}</Titulo>
      <div className="flex items-center gap-2">
        {sugIdade
          ? <Idade label="Idade sugerida mínima" value={sugMin} min={t.ageMin} on={(v) => edit({ ageRange: [v, Math.max(sugMax, v)] })} />
          : <Idade label="Idade mínima" value={t.ageMin} max={25} on={(v) => edit({ ageMin: v })} />}
        <span className="text-sm text-muted-foreground">-</span>
        <Idade mais disabled={!sugIdade} label="Idade sugerida máxima" value={sugIdade ? sugMax : 65} min={sugIdade ? sugMin : 65} on={(v) => edit({ ageRange: [Math.min(sugMin, v), v] })} />
      </div>
      <Sugestao on={sugIdade} texto="Também alcançamos pessoas fora da sua faixa etária quando for provável melhorar a performance." onChange={(v) => edit({ ageRange: v ? [t.ageMin, 65] : undefined })} />
    </Box>
  );
  const generoLimite = (
    <Box className={cn("space-y-3", generoSug ? azul : neutra)}>
      <Titulo icon={IconUsers}>Gênero{generoSug && selo}</Titulo>
      {botoesGenero((v) => (!generoSug && v !== "all" ? travarGenero(v) : edit({ gender: v })))}
      <Sugestao on={generoSug} texto="Também alcançamos pessoas fora do gênero selecionado quando for provável melhorar a performance." onChange={(v) => (v || t.gender === "all" ? setGeneroSug(v) : travarGenero(t.gender))} />
    </Box>
  );

  return (
    <>
      {/* como na referência, o cartão do público tem p-4 e 12px entre o cabeçalho e o conteúdo.
          shortcut: o mb-3 mira o 1º div do Section; se o Section mudar, trocar por uma prop do cabeçalho */}
      <Section title="Público-Alvo" icon={IconTargetArrow} iconClassName="size-5" className="pb-4 pt-4 [&>div:first-child]:mb-3"
        right={
          <DicaAdvantage>
            <label className="flex cursor-pointer items-center gap-2">
              <Chave verde on={t.advantage} onChange={(v) => edit(v ? { advantage: true, ageRange: [t.ageMin, t.ageMax], ageMin: Math.min(t.ageMin, 25), ageMax: 65 } : semAdvantage)} label="Advantage+ público" />
              <span className={cn("flex items-center gap-1 text-sm font-medium transition-colors", t.advantage ? "text-[#4ade80]" : "text-muted-foreground")}><IconSparkles className="size-4" />Advantage+</span>
            </label>
          </DicaAdvantage>
        }>
        <div className="flex items-center gap-2">
          <Select aria-label="Usar um público salvo" className={`${field} min-w-0 flex-1 text-muted-foreground`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ targeting: p.data }); setUI({ tform: paraForm(p.data), customTargeting: p.name }); } }}>
            <option value="" className="text-muted-foreground">Usar um público salvo</option>
            {lk.presets.filter((p) => p.kind === "targeting").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <SalvarPreset dados={() => cfg.targeting ?? buildTargeting(t)} />
        </div>
        <div className="h-px bg-border" />
        {ui.customTargeting && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">Usando o público “{ui.customTargeting}”. Alterar qualquer campo abaixo substitui a segmentação dele.</p>}

        {t.advantage && limitar ? (
          <>
            <div className="space-y-4">
              {locais}
              {anunciante}
              {excluirLocal(false)}
              {faixaLimite}
              {generoLimite}
              <Publicos {...audProps} tom={neutra} icon={IconUserPlus} title="Incluir Públicos Personalizados" info={incluirInfo} field="customAudienceIds" />
              <Publicos {...audProps} tom={neutra} icon={IconUserMinus} title="Excluir Públicos Personalizados" field="excludedAudienceIds" />
              {interesses(neutra)}
              {excluirInteresses}
              {idiomas(false)}
            </div>
            <button type="button" onClick={() => setLimitar(false)} className={cn(grande, "justify-center text-primary")}><IconSparkles className="mr-2 size-3.5" />Mudar para configuração recomendada</button>
          </>
        ) : (
          <>
            {/* com Advantage+ desligado, gênero, idiomas e públicos incluídos viram limites (Controles), como na referência */}
            <Recolhivel icon={IconSettings} iconClassName="text-white/70" title="Controles" info={t.advantage ? "Configurações obrigatórias. Mesmo com Advantage+ ativo, não alcançaremos pessoas fora dessas configurações." : "Configurações obrigatórias. O público será limitado exatamente a essas configurações."}>
              {locais}
              {anunciante}
              {excluirLocal(true)}
              {t.advantage ? (
                <div className="grid gap-3 sm:grid-cols-2">{faixa}{idiomas(true)}</div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">{faixa}{genero(neutra)}</div>
                  {idiomas(true)}
                  <Publicos {...audProps} tom={neutra} icon={IconUserPlus} title="Incluir Públicos Personalizados" info="Inclua públicos personalizados específicos para que seus anúncios sejam exibidos para as pessoas nesses públicos." field="customAudienceIds" />
                </>
              )}
              <Publicos {...audProps} tom={neutra} icon={IconUserMinus} title="Excluir Públicos Personalizados" info="Exclua públicos personalizados específicos (ex: compradores, leads) para não mostrar anúncios para eles." field="excludedAudienceIds" />
            </Recolhivel>

            <div className="py-1"><div className="h-px bg-border" /></div>

            <Recolhivel icon={IconBulb} iconClassName="text-blue-500" title="Sugestões de Público" infoClassName="max-w-[280px]" className={t.advantage ? undefined : "space-y-2"} info="Adicione interesses para orientar a IA do Meta. Com Advantage+ ativo, o sistema priorizará esses interesses antes de expandir para outros públicos.">
              {t.advantage && (
                <>
                  <Publicos {...audProps} tom={azul} icon={IconUserPlus} title="Incluir Públicos Personalizados" info={incluirInfo} field="customAudienceIds" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Box className={cn("space-y-2", azul)}>
                      <Titulo icon={IconUsers}>Faixa Etária Sugerida</Titulo>
                      <span className="flex items-center gap-2">
                        <Idade label="Idade sugerida mínima" value={sugMin} min={t.ageMin} on={(v) => edit({ ageRange: [v, Math.max(sugMax, v)] })} />
                        <span className="text-sm text-muted-foreground">-</span>
                        <Idade mais label="Idade sugerida máxima" value={sugMax} min={sugMin} on={(v) => edit({ ageRange: [Math.min(sugMin, v), v] })} />
                      </span>
                    </Box>
                    {genero(azul)}
                  </div>
                </>
              )}
              {interesses(azul)}
              {excluirInteresses}
            </Recolhivel>

            {t.advantage && (
              <button type="button" onClick={() => setLimitar(true)} className="flex w-full cursor-pointer items-center gap-2 rounded-[10px] border border-dashed border-primary/30 p-3 text-sm text-primary transition-colors hover:border-primary/50 hover:bg-primary/5">
                <IconSettings className="size-4" /><span className="font-medium">Limitar ainda mais o alcance dos seus anúncios</span>
              </button>
            )}
          </>
        )}
      </Section>

      <section className="rounded-[14px] border border-border bg-card shadow-sm">
        <button type="button" aria-expanded={advOpen} onClick={() => setAdvOpen(!advOpen)} className="flex h-[52px] w-full cursor-pointer items-start justify-between gap-3 px-4 pt-2.5 text-left text-[16px] font-semibold leading-6">
          <span className="flex items-center">
            Configurações Avançadas do Conjunto
            {t.os && t.os !== "all" && <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium"><IconDeviceMobile className="size-3" />{t.os === "ios" ? "iOS" : "Android"}</span>}
          </span>
          <IconChevronDown className={cn("mt-1 size-4 shrink-0 transition-transform duration-150", advOpen && "rotate-180")} />
        </button>
        {advOpen && (
          <div className="space-y-4 px-4 pb-4">
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><IconSparkles className="size-4 text-primary" />Posicionamentos</h3>
              <div className="rounded-[10px] border border-border bg-linear-to-r from-primary/5 to-primary/10 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-3 text-sm font-medium"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><IconSparkles className="size-5" /></span><span className="flex items-center">Advantage+ Posicionamentos<Info ajuda rotulo="Advantage+ Posicionamentos" text="Meta otimiza automaticamente onde seus anúncios aparecem" /></span></span>
                  {/* desligar começa sem nada marcado, como na referência */}
                  <Chave on={auto} label="Posicionamentos Advantage+" onChange={(v) => edit({ platforms: [], positions: v ? undefined : {} })} />
                </div>
              </div>
            </div>
            {!auto && (
              <div className="space-y-2">
                <span className="block text-xs font-medium text-muted-foreground">Configurações Rápidas</span>
                <div className="flex flex-wrap gap-2">
                  {RAPIDAS.map(([l, v], i) => <Button key={l} type="button" variant="outline" className="h-8 text-xs has-[>svg]:px-2.5" onClick={() => setPosicoes(v)}>{i === 0 && <IconChecks className="mr-1 size-3.5" />}{l}</Button>)}
                </div>
              </div>
            )}
            {/* sistema móvel e Wi-Fi não mexem no Desktop: buildTargeting já manda só celular nesses casos */}
            <div className="space-y-3 rounded-[10px] bg-accent/30 p-3">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-muted-foreground">Dispositivos</span>
                <div className="flex flex-wrap gap-4">
                  {DEVICES.map(([v, l, Icon]) => (
                    <label key={v} className="flex cursor-pointer items-center gap-2">
                      <Caixa checked={devices.includes(v)} onChange={(on) => toggleDevice(v, on)} /><span className="flex items-center gap-1.5 text-sm"><Icon className="size-4" />{l}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">Sistema operacional móvel<Info ajuda rotulo="Sistema operacional móvel" text="Limita a entrega ao sistema escolhido. O padrão exibe em ambos." /></span>
                <div role="radiogroup" aria-label="Sistema operacional móvel" className="flex flex-wrap gap-4">
                  {([["all", "Android e iOS"], ["android", "Android"], ["ios", "iOS"]] as const).map(([v, l]) => {
                    const on = (t.os ?? "all") === v;
                    return (
                      <label key={v} className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                        <input type="radio" name="os-movel" className="peer sr-only" checked={on} onChange={() => edit({ os: v })} />
                        {/* rádio da referência: a borda continua cinza quando marcado, só a bolinha fica azul */}
                        <span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30 shadow-xs transition-[box-shadow] peer-focus-visible:border-ring peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50">{on && <span className="size-2 rounded-full bg-primary" />}</span>
                        {l}
                      </label>
                    );
                  })}
                </div>
              </div>
              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-accent pt-2">
                <span className="flex items-center gap-2 text-sm font-medium"><IconWifi className="size-4 text-muted-foreground" />Apenas Wi-Fi</span>
                <Chave on={!!t.wifiOnly} label="Apenas Wi-Fi" onChange={(v) => edit({ wifiOnly: v || undefined })} />
              </label>
            </div>
            {!auto && (
              <div className="animate-in slide-in-from-top-2 space-y-2 duration-200">
                <span className="block text-xs font-medium text-muted-foreground">Plataformas</span>
                <div className="space-y-2">
                  {PLATAFORMAS.map((p) => <CartaoPlataforma key={p.id} p={p} ativa={fresco || marcadas(p.id).length > 0} marcadas={marcadas(p.id)} onChange={(v) => setPosicoes({ ...Object.fromEntries(PLATAFORMAS.map((x) => [x.id, marcadas(x.id)])), [p.id]: v })} />)}
                </div>
              </div>
            )}
            {!auto && !PLATAFORMAS.some((p) => marcadas(p.id).length) && (
              <div role="alert" className="flex items-start gap-2 rounded-[10px] border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <IconInfoCircle className="mt-0.5 size-4 shrink-0" />
                <div><p className="font-semibold">Posicionamentos inválidos:</p><p className="mt-0.5">Selecione pelo menos um posicionamento válido</p></div>
              </div>
            )}
            {t.wifiOnly && <div className="flex flex-wrap items-center gap-1.5 px-1"><span className="rounded-full border border-transparent bg-[rgb(234,81,83)] px-2 py-0.5 text-[11px] text-white">Apenas Wi-Fi</span></div>}
          </div>
        )}
      </section>
    </>
  );
}

// cartão de uma plataforma (começa aberto; fechar desmonta o corpo): azul quando `ativa`, selo n/total à direita (vermelho, mais
// apagado com 0), "Selecionar Tudo" (vira "Desmarcar Tudo" só com todas marcadas, inclusive as desabilitadas) e as posições em 2 colunas
function CartaoPlataforma({ p, ativa, marcadas, onChange }: { p: (typeof PLATAFORMAS)[number]; ativa: boolean; marcadas: string[]; onChange: (v: string[]) => void }) {
  const [aberto, setAberto] = useState(true);
  const soltas = livres(p.id);
  const todas = p.pos.every(([k]) => marcadas.includes(k));
  return (
    <div className={cn("overflow-hidden rounded-[10px] border transition-colors", ativa ? "border-primary/50 bg-primary/5" : "border-border")}>
      <button type="button" aria-expanded={aberto} onClick={() => setAberto(!aberto)} className="flex w-full cursor-pointer items-center justify-between gap-2 p-3 text-left outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50">
        <span className="flex min-w-0 items-center gap-2">
          <p.Icone className="size-4 shrink-0" />
          <span className="flex items-center text-sm font-medium">
            {p.nome}
            {/* span e não botão: fica dentro do botão do cabeçalho; o texto da dica vai em sr-only para o leitor de tela */}
            {p.sub && <Balao largo offset={16} text={p.sub}><span className="ml-1 inline-flex size-6 shrink-0 cursor-help items-center justify-center text-muted-foreground"><Ajuda className="size-3.5" /><span className="sr-only">{p.sub}</span></span></Balao>}
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span className={cn("inline-flex shrink-0 items-center rounded-full border border-transparent px-2 py-0.5 text-xs font-medium text-white", marcadas.length ? "bg-[rgb(234,81,83)]" : "bg-destructive/60")}>{marcadas.length}/{p.pos.length}</span>
          <IconChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", aberto && "rotate-180")} />
        </span>
      </button>
      {aberto && (
        <div className="border-t bg-background/50 px-3 pb-3 pt-1">
          <label className="mb-2 flex cursor-pointer items-center gap-2 rounded-[4px] border-b p-2 hover:bg-accent">
            <Caixa checked={todas} onChange={() => onChange(todas ? [] : soltas)} /><span className="text-xs font-semibold">{todas ? "Desmarcar Tudo" : "Selecionar Tudo"}</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {p.pos.map(([k, l, off]) => {
              const linha = (
                <label key={k} className={cn("flex h-10 items-center gap-2 rounded-[4px] p-2", off ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-accent")}>
                  <Caixa disabled={off} checked={marcadas.includes(k)} onChange={(on) => onChange(on ? [...marcadas, k] : marcadas.filter((x) => x !== k))} />
                  <span className="block"><span className={cn("text-xs font-medium", off && "text-muted-foreground")}>{l}</span></span>
                </label>
              );
              return off ? <Balao key={k} text="A Meta não aceita este posicionamento">{linha}</Balao> : linha;
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// "+ Adicionar localização" (350px): países populares sem texto; com 2+ letras busca na Meta. Na exclusão o tipo vem com ícone, sem emoji
function Local({ lista, first, excluir, onPick, children, ...p }: { lista: Geo[]; first: string; excluir?: boolean; onPick: (f: Found) => void; children: React.ReactNode; className: string; defaultOpen?: boolean; onClose?: (escolheu: boolean) => void }) {
  const op = (f: Found): Opcao => {
    const tipo = f.key.split(":")[0] as Geo["type"];
    const I = ICONE[tipo];
    const sub = tipo === "country_group" ? <><Mundo className="mr-1 inline size-3" />{NOME[tipo]}</> : excluir && I ? <><I className="inline size-3" /> {NOME[tipo]}</> : TIPO[tipo] ?? f.detail;
    return { value: f.key, label: f.title ?? f.name, sub, on: lista.some((g) => `${g.type}:${g.key}` === f.key), f };
  };
  const populares = { label: "Países populares", items: POPULARES.map(([k, name]) => op({ key: `country:${k}`, name })) };
  return (
    <Escolher {...p} width={350} busca="Buscar país, estado, cidade..." resultados="Resultados" run={(q) => searchGeo(first, q)} mapa={op}
      grupos={excluir ? [populares] : [{ label: "Regiões e Grupos", items: GRUPOS.map(([k, name]) => op({ key: `country_group:${k}`, name })) }, populares]} vazio="Nenhuma localização encontrada."
      onPick={(o) => o.f && onPick(o.f)}>
      {children}
    </Escolher>
  );
}

// "Salvar preset" da referência: janela de 512px com o nome; grava a segmentação atual como público salvo
function SalvarPreset({ dados }: { dados: () => Record<string, unknown> }) {
  const [aberta, setAberta] = useState(false);
  const [nome, setNome] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation(); // o submit não sobe pelo portal até o formulário do assistente
    if (!nome.trim() || busy) return;
    setBusy(true);
    setErro(null);
    const r = await salvarPresetSegmentacao({ name: nome, data: dados() });
    setBusy(false);
    if (!r.ok) return setErro(r.error);
    setAberta(false);
    toast.success("Preset salvo");
  }
  return (
    <>
      <Button type="button" variant="outline" size="icon" title="Salvar preset" aria-label="Salvar preset" onClick={() => { setNome(""); setErro(null); setAberta(true); }}><IconDeviceFloppy /></Button>
      <Dialog.Root open={aberta} onOpenChange={(o) => { if (!busy) setAberta(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          {/* left 50vw: centro da janela inteira, como na referência (o Base UI deixa scrollbar-gutter no html) */}
          <Dialog.Popup initialFocus={nomeRef} className="fixed left-[50vw] top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <form onSubmit={salvar} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2 pr-6">
                <Dialog.Title className="text-lg font-semibold leading-none">Salvar Preset de Segmentação</Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">Salve a segmentação atual para reutilizar em futuras campanhas.</Dialog.Description>
              </div>
              <input ref={nomeRef} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={100} placeholder="Nome do preset..." aria-label="Nome do preset" className={cn(field, "w-full")} />
              {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Dialog.Close disabled={busy} className={cn(buttonVariants({ variant: "outline" }), "px-4")}>Cancelar</Dialog.Close>
                <Button type="submit" className="border-0 px-4" disabled={!nome.trim() || busy}>{busy && <Loader2 className="animate-spin" />}Salvar</Button>
              </div>
            </form>
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

// "+ Adicionar público" (360px) + atualizar; os públicos vêm de cada conta (com mais de uma, o nome da conta vira o grupo).
// Como na referência: as fichas ficam numa linha acima dos botões, a lista continua aberta ao escolher e o escolhido fica apagado;
// personalizados e semelhantes em grupos separados, com o tamanho embaixo do nome
function Publicos({ icon, title, info, tom, field: f, accounts, lk, aud, load, patch }: { icon: React.ComponentType<{ className?: string }>; title: string; info?: string; tom: string; field: AudField; accounts: NonNullable<Draft["accounts"]>; lk: StepProps["lk"]; aud: Record<string, Found[] | string>; load: (id: string) => Promise<void>; patch: (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => void }) {
  const semConta = !accounts.length;
  const nome = (acc: string, id: string) => { const au = aud[acc]; return (Array.isArray(au) ? au.find((x) => x.key === id)?.name : undefined) ?? id; };
  const fichas = accounts.flatMap((a) => (a[f] ?? []).map((id) => ({ k: `${a.adAccountId}|${id}`, l: nome(a.adAccountId, id), icon: <IconUsers className="size-3.5 shrink-0 text-violet-500" /> })));
  const carregar = (todas: boolean) => { for (const a of accounts) if (todas || !(a.adAccountId in aud)) void load(a.adAccountId); };
  const alternar = (k: string) => {
    const [acc, id] = k.split("|");
    const ids = accounts.find((a) => a.adAccountId === acc)?.[f] ?? [];
    patch(acc, { [f]: ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id] });
  };
  const grupos = accounts.flatMap((a) => {
    const au = aud[a.adAccountId];
    const ids = a[f] ?? [];
    const conta = accounts.length > 1 ? lk.accounts.find((x) => x.id === a.adAccountId)?.name ?? a.adAccountId : null;
    return ([false, true] as const).map((sem) => ({
      label: conta ? (sem ? `${conta} · Públicos Semelhantes` : conta) : sem ? "Públicos Semelhantes" : "Públicos Personalizados",
      items: (Array.isArray(au) ? au : []).filter((x) => semelhante(x) === sem).map((x) => ({ value: `${a.adAccountId}|${x.key}`, label: x.name, sub: x.detail, on: ids.includes(x.key), icon: sem ? <UsersRound className="size-3.5 shrink-0 text-blue-500" /> : <IconUsers className="size-3.5 shrink-0 text-violet-500" /> })),
    }));
  });
  const erros = [...new Set(accounts.map((a) => aud[a.adAccountId]).filter((x): x is string => typeof x === "string"))];
  const aviso = accounts.some((a) => !(a.adAccountId in aud)) ? <span className="text-muted-foreground">Carregando...</span> : erros.length ? <span role="alert" className="text-destructive">{erros.join(" ")}</span> : undefined;
  return (
    <Box className={cn("space-y-2", tom)}>
      <Titulo icon={icon}>{title}{info && <Info ajuda rotulo={title} text={info} />}</Titulo>
      <Fichas className="gap-1.5" items={fichas} onRemove={alternar} />
      <div className="flex items-center gap-1">
        <Escolher manter className={mini} width={360} busca="Buscar públicos..." grupos={grupos} aviso={aviso} vazio="Nenhum público encontrado." disabled={semConta} title={semConta ? "Selecione uma conta no passo Campanha." : undefined} onOpen={() => carregar(false)} onPick={(o) => alternar(o.value)}>
          <IconPlus />Adicionar público
        </Escolher>
        <Balao text="Atualizar lista de públicos do Meta">
          <button type="button" aria-label="Atualizar lista de públicos do Meta" disabled={semConta} onClick={() => carregar(true)} className={cn(mini, "w-7 justify-center px-0 [&_svg]:size-3.5")}><IconRefresh /></button>
        </Balao>
      </div>
    </Box>
  );
}
