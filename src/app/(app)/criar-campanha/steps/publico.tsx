"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Ban, Building2, ChevronDown, Globe, Languages, Lightbulb, Loader2, MapPin, Monitor, Plus, RefreshCw, Save, Settings, Smartphone, Sparkles, Target, TriangleAlert, UserMinus, UserPlus, Users, Wifi, X, type LucideIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Select } from "@/components/app/select";
import { Button, buttonVariants } from "@/components/ui/button";
import { buildTargeting, type Geo, type TForm } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { cn } from "@/lib/utils";
import { calcularAlcance, listAudiences, searchGeo, searchInterests, searchLocales, sugerirDsa, type Found } from "../actions";
import type { Draft, StepProps } from "../types";
import { Box } from "./c3";
import { salvarPresetSegmentacao } from "./preset-actions";
import { azul, Balao, Caixa, Chave, Escolher, Fichas, Info, mini, neutra, Recolhivel, Titulo, type Opcao } from "./publico-ui";
import { field, Section } from "./ui";

const PLATAFORMAS = [["facebook", "Facebook"], ["instagram", "Instagram"], ["audience_network", "Audience Network"], ["messenger", "Messenger"]] as const;
const DEVICES = [["mobile", "Dispositivos Móveis", Smartphone], ["desktop", "Desktop", Monitor]] as const;
const GENEROS = [["all", "Todos"], ["1", "Masculino"], ["2", "Feminino"]] as const;
type AudField = "customAudienceIds" | "excludedAudienceIds";
const IDADES = Array.from({ length: 48 }, (_, i) => i + 18); // 18 a 65, como na referência
// sem texto, "+ Adicionar localização" mostra os países populares; o subtítulo de cada item traz o tipo
const POPULARES = [["BR", "Brazil"], ["US", "United States"], ["PT", "Portugal"], ["AR", "Argentina"], ["MX", "Mexico"]] as const;
const TIPO: Record<string, string> = { country: "🌍 País", region: "📍 Estado/Região", city: "🏙️ Cidade" };
const ICONE: Record<Geo["type"], LucideIcon> = { country: Globe, region: MapPin, city: Building2 };
// botão de largura total (32px) que abre a busca de interesses
const grande = "flex h-8 w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-input bg-input/30 text-[14px] font-medium outline-none transition-colors hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const ORDEM_GEO: Record<Geo["type"], number> = { country: 0, region: 1, city: 2 };

// idade em lista de 96px; "65+" só na máxima; a lista começa em `min` (a máxima começa na mínima); um valor antigo abaixo de 18 continua visível
function Idade({ label, value, min = 18, max = 65, mais, on }: { label: string; value: number; min?: number; max?: number; mais?: boolean; on: (v: number) => void }) {
  const lista = IDADES.filter((a) => (a >= min && a <= max) || a === value);
  if (value < 18) lista.unshift(value);
  return (
    <Select aria-label={label} className={`${field} w-[96px] font-medium text-foreground`} value={value} onChange={(e) => on(Number(e.target.value))}>
      {lista.map((a) => <option key={a} value={a}>{mais && a === 65 ? "65+" : String(a)}</option>)}
    </Select>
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
    return type === "country" || type === "region" || type === "city" ? { type, key, name: f.name, ...(f.country ? { country: f.country } : {}) } : null;
  };
  const addGeo = (field: "geo" | "excludedGeo") => (f: Found) => {
    const g = geoOf(f);
    const list = t[field] ?? [];
    if (!g || list.some((x) => x.key === g.key && x.type === g.type)) return;
    // país que contém um estado/cidade já escolhido: a Meta não aceita os dois juntos (aviso da referência)
    const dentro = g.type === "country" ? list.filter((x) => x.type !== "country" && x.country === g.key) : [];
    if (dentro.length) {
      const nomes = dentro.map((x) => x.name).join(", ");
      return void toast.warning(`${g.name} inclui ${nomes}, que já está no público. A Meta não aceita os dois juntos: remova ${nomes} antes de adicionar ${g.name}.`);
    }
    edit({ [field]: [...list, g] });
  };
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });

  // públicos personalizados de cada conta, carregados sob demanda
  const [aud, setAud] = useState<Record<string, Found[] | string>>({});
  const carregarAud = async (id: string) => {
    const r = await listAudiences(id);
    setAud((x) => ({ ...x, [id]: r.ok ? r.results : r.error }));
  };

  // alcance estimado da segmentação atual (vale só para a que foi calculada)
  const key = JSON.stringify(cfg.targeting ?? {});
  const [reach, setReach] = useState<{ key: string; busy?: boolean; text?: string; error?: string } | null>(null);
  const calcular = async () => {
    setReach({ key, busy: true });
    const r = await calcularAlcance(first, cfg.targeting ?? {});
    setReach(r.ok ? { key, text: `${r.lower.toLocaleString("pt-BR")} – ${r.upper.toLocaleString("pt-BR")} pessoas` } : { key, error: r.error });
  };
  const alcance = reach?.key === key ? reach : null;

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

  const auto = t.platforms.length === 0;
  const devices = t.devices?.length ? t.devices : (["mobile", "desktop"] as const);
  const toggleDevice = (d: "mobile" | "desktop", on: boolean) => {
    const next = on ? [...new Set([...devices, d])] : devices.filter((x) => x !== d);
    if (next.length) edit({ devices: next.length === 2 ? undefined : [...next] }); // o último não desmarca, como na referência
  };

  // países antes de estados e cidades, como na referência
  const geoItems = (l: Geo[], excluido?: boolean) => [...l].sort((a, b) => ORDEM_GEO[a.type] - ORDEM_GEO[b.type]).map((g) => { const I = excluido ? Ban : ICONE[g.type]; return { k: g.type + g.key, l: g.name, icon: <I className={cn("mr-1 size-3 shrink-0", !excluido && "text-muted-foreground")} /> }; });
  const exGeo = t.excludedGeo ?? [];
  const exInt = t.excludedInterests ?? [];
  const locales = t.locales ?? [];
  const [exGeoOpen, setExGeoOpen] = useState(false);
  const [exIntOpen, setExIntOpen] = useState(false);
  const [advOpen, setAdvOpen] = useState(true);
  const sugMin = Math.max(18, t.ageRange?.[0] ?? t.ageMin);
  const sugMax = Math.max(sugMin, t.ageRange?.[1] ?? t.ageMax);
  const audProps = { accounts, lk, aud, load: carregarAud, patch: patchAcc };

  // busca de interesses (340px): abas Interesses | Comportamentos; comportamentos ainda não existem no AdsForge
  const abas = (
    <div role="tablist" aria-label="Tipo de segmentação" className="flex border-b border-border">
      <button type="button" role="tab" aria-selected className="h-[34px] flex-1 cursor-pointer border-b-2 border-primary text-xs font-medium text-primary">Interesses</button>
      <button type="button" role="tab" aria-selected={false} aria-disabled title="Busca de comportamentos ainda não disponível no AdsForge." className="h-[34px] flex-1 cursor-not-allowed border-b-2 border-transparent text-xs font-medium text-muted-foreground opacity-50">Comportamentos</button>
    </div>
  );
  const interesse = (lista: { id: string }[], add: (f: Found) => void) => ({
    topo: abas, width: 340, busca: "Buscar interesses...", resultados: "Interesses", negrito: true,
    run: (q: string) => searchInterests(first, q),
    mapa: (f: Found): Opcao => ({ value: f.key, label: f.name, sub: f.detail, on: lista.some((i) => i.id === f.key), f }),
    onPick: (o: Opcao) => o.f && add(o.f),
  });

  const faixa = (
    <Box className={cn("space-y-2", neutra)}>
      <Titulo icon={Users}>Faixa Etária</Titulo>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-2"><span className="text-xs font-medium text-muted-foreground">Mínima</span><Idade label="Idade mínima" value={t.ageMin} max={t.advantage ? 25 : 65} on={(v) => edit({ ageMin: v, ...(t.ageMax < v ? { ageMax: v } : {}), ...(t.advantage && t.ageRange && t.ageRange[0] < v ? { ageRange: [v, Math.max(v, t.ageRange[1])] as [number, number] } : {}) })} /></span>
        {/* sem Advantage+ a máxima é limite de verdade: fica aqui em Controles, não em Sugestões */}
        {!t.advantage && (
          <>
            <span className="text-muted-foreground">—</span>
            <span className="flex items-center gap-2"><span className="text-xs font-medium text-muted-foreground">Máxima</span><Idade mais label="Idade máxima" value={t.ageMax} min={t.ageMin} on={(v) => edit({ ageMax: v, ...(v < t.ageMin ? { ageMin: v } : {}) })} /></span>
          </>
        )}
      </div>
    </Box>
  );
  const genero = (tom: string) => (
    <Box className={cn("space-y-2", tom)}>
      <Titulo icon={Users}>Gênero</Titulo>
      <div role="radiogroup" aria-label="Gênero" className="flex flex-wrap gap-2">
        {GENEROS.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={t.gender === v} onClick={() => edit({ gender: v })} className={cn("h-8 cursor-pointer rounded-[8px] border px-3 text-[14px] font-medium transition-colors duration-150", t.gender === v ? "border-transparent bg-primary text-white" : "border-input bg-input/30 hover:bg-input/50", "outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50")}>{l}</button>
        ))}
      </div>
    </Box>
  );
  const idiomas = (
    <Box className={cn("space-y-2", neutra)}>
      <Titulo icon={Languages}>Idiomas<Info text="Selecione idiomas específicos para atingir usuários que usam o Facebook nesses idiomas. Deixe vazio para todos os idiomas." /></Titulo>
      <div className="flex flex-wrap gap-2">
        <Fichas className="contents" items={locales.map((l) => ({ k: String(l.id), l: l.name }))} onRemove={(k) => edit({ locales: locales.filter((l) => String(l.id) !== k) })} />
        <Escolher label="Adicionar idioma" className={cn(mini, "text-primary")} width={280} busca="Buscar idioma..." vazio="Nenhum idioma encontrado." run={(q) => searchLocales(first, q)}
          mapa={(f) => ({ value: f.key, label: f.name, on: locales.some((l) => String(l.id) === f.key), f })}
          onPick={(o) => !locales.some((l) => String(l.id) === o.value) && edit({ locales: [...locales, { id: Number(o.value), name: o.label }] })}>
          <Plus />Adicionar
        </Escolher>
      </div>
    </Box>
  );
  const anunciante = eu && (
    <div className="space-y-3 rounded-[10px] border border-amber-400/30 bg-amber-400/10 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <TriangleAlert className="size-4 shrink-0 text-amber-400" />
        <span className="text-[14px] font-medium">Anunciante (obrigatório pra anúncios na Europa)</span>
        <Info ajuda text="O Facebook exige saber quem está anunciando sempre que o público inclui a Europa. Coloque o nome real da pessoa ou marca. Esse valor vai como beneficiário e pagador no anúncio (Digital Services Act)." />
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
  const excluirLocal = exGeoOpen || exGeo.length > 0 ? (
    <div className="space-y-2 rounded-[10px] bg-destructive/5 p-3">
      <Titulo icon={Ban} iconClassName="text-destructive">Excluir Localizações<Info ajuda text="Exclua países, estados ou cidades onde você NÃO quer exibir seus anúncios." /></Titulo>
      <div className="flex flex-wrap gap-2">
        {/* removendo a última exclusão a caixa some e volta o botão */}
        <Fichas className="contents" tom="exclusaoLocal" prefixo="Remover exclusão de" items={geoItems(exGeo, true)} onRemove={(k) => { const resto = exGeo.filter((g) => g.type + g.key !== k); edit({ excludedGeo: resto }); if (!resto.length) setExGeoOpen(false); }} />
        <Local lista={exGeo} first={first} defaultOpen={!exGeo.length} onPick={addGeo("excludedGeo")} onClose={(escolheu) => { if (!escolheu && !exGeo.length) setExGeoOpen(false); }} className={cn(mini, "h-6 text-destructive")}><Plus />Excluir localização</Local>
      </div>
    </div>
  ) : (
    <div><button type="button" onClick={() => setExGeoOpen(true)} className={cn(mini, "text-destructive hover:bg-destructive/10")}><Ban />Excluir localização</button></div>
  );
  const interesses = (
    <Box className={cn("space-y-2", azul)}>
      <Fichas tom="azul" items={t.interests.map((i) => ({ k: i.id, l: i.name, icon: <Lightbulb className="size-3 shrink-0" /> }))} onRemove={(k) => edit({ interests: t.interests.filter((i) => i.id !== k) })} />
      <Escolher {...interesse(t.interests, (f) => { if (!t.interests.some((i) => i.id === f.key)) edit({ interests: [...t.interests, { id: f.key, name: f.name }] }); })} className={grande}><Plus className="size-4" />Adicionar interesse ou comportamento</Escolher>
    </Box>
  );
  // o link vira a caixa tracejada "Excluir Segmentação", que não fecha
  const excluirInteresses = exIntOpen || exInt.length > 0 ? (
    <div className="space-y-2 rounded-[10px] border border-dashed border-red-800/30 bg-red-900/10 p-3">
      <Titulo icon={Ban} iconClassName="text-destructive" className="text-xs text-destructive">Excluir Segmentação</Titulo>
      <Fichas tom="exclusao" prefixo="Remover exclusão de" items={exInt.map((i) => ({ k: i.id, l: i.name, icon: <Lightbulb className="size-3 shrink-0" /> }))} onRemove={(k) => edit({ excludedInterests: exInt.filter((i) => i.id !== k) })} />
      <Escolher {...interesse(exInt, (f) => { if (!exInt.some((i) => i.id === f.key)) edit({ excludedInterests: [...exInt, { id: f.key, name: f.name }] }); })} className={cn(grande, "text-destructive")}><Plus className="size-4" />Adicionar exclusão</Escolher>
    </div>
  ) : (
    <div><button type="button" onClick={() => setExIntOpen(true)} className="inline-flex cursor-pointer items-center gap-1.5 px-3 text-xs text-muted-foreground transition-colors hover:text-destructive"><Ban className="size-3" />Excluir interesses ou comportamentos</button></div>
  );
  const incluirInfo = "Com o Advantage+ ligado, a Meta usa estes públicos como sugestão e também alcança pessoas fora deles quando for provável melhorar a performance.";

  return (
    <>
      <Section title="Público-Alvo" icon={Target}
        right={
          <label className="flex cursor-pointer items-center gap-2">
            {/* como na referência: ligar leva a faixa escolhida para a Faixa Etária Sugerida; desligar traz a sugerida de volta como mínima/máxima */}
            <Chave verde on={t.advantage} onChange={(v) => edit(v ? { advantage: true, ageRange: [t.ageMin, t.ageMax], ageMin: Math.min(t.ageMin, 25), ageMax: 65 } : { advantage: false, ageMin: t.ageRange?.[0] ?? t.ageMin, ageMax: t.ageRange?.[1] ?? t.ageMax, ageRange: undefined })} label="Advantage+ público" />
            <span className={cn("flex items-center gap-1 text-[14px] font-medium transition-colors", t.advantage ? "text-green-400" : "text-muted-foreground")}><Sparkles className="size-4" />Advantage+</span>
          </label>
        }>
        <div className="flex items-center gap-2">
          <Select aria-label="Usar um público salvo" className={`${field} min-w-0 flex-1 text-muted-foreground`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ targeting: p.data }); setUI({ customTargeting: p.name }); } }}>
            <option value="">Usar um público salvo</option>
            {lk.presets.filter((p) => p.kind === "targeting").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <SalvarPreset dados={() => cfg.targeting ?? buildTargeting(t)} />
        </div>
        {ui.customTargeting && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">Usando o público “{ui.customTargeting}”. Alterar qualquer campo abaixo substitui a segmentação dele.</p>}

        {/* com Advantage+ desligado, gênero, idiomas e públicos incluídos viram limites (Controles), como na referência */}
        <Recolhivel icon={Settings} iconClassName="text-white/70" title="Controles" info="Configurações obrigatórias. Mesmo com Advantage+ ativo, não alcançaremos pessoas fora dessas configurações.">
          <Box className={cn("space-y-2", neutra)}>
            <Titulo icon={Globe}>Localizações<Info ajuda text="Busque países, estados ou cidades. Digite pelo menos 2 caracteres para buscar." /></Titulo>
            <div className="flex flex-wrap gap-2">
              <Fichas className="contents" items={geoItems(t.geo)} onRemove={(k) => edit({ geo: t.geo.filter((g) => g.type + g.key !== k) })} />
              <Local lista={t.geo} first={first} onPick={addGeo("geo")} className={cn(mini, "text-primary")}><Plus />Adicionar localização</Local>
            </div>
            {t.geo.length > 0 && <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"><Globe className="size-3" />País • <MapPin className="size-3" />Estado • <Building2 className="size-3" />Cidade</p>}
          </Box>
          {anunciante}
          {excluirLocal}
          {t.advantage ? (
            <div className="grid gap-3 sm:grid-cols-2">{faixa}{idiomas}</div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">{faixa}{genero(neutra)}</div>
              {idiomas}
              <Publicos {...audProps} tom={neutra} icon={UserPlus} title="Incluir Públicos Personalizados" info="Inclua públicos personalizados específicos para que seus anúncios sejam exibidos para as pessoas nesses públicos." field="customAudienceIds" />
            </>
          )}
          <Publicos {...audProps} tom={neutra} icon={UserMinus} title="Excluir Públicos Personalizados" info="Exclua públicos personalizados específicos (ex: compradores, leads) para não mostrar anúncios para eles." field="excludedAudienceIds" />
        </Recolhivel>

        <div className="py-1"><div className="h-px bg-border" /></div>

        <Recolhivel icon={Lightbulb} iconClassName="text-blue-500" title="Sugestões de Público" info="Adicione interesses para orientar a IA do Meta. Com Advantage+ ativo, o sistema priorizará esses interesses antes de expandir para outros públicos.">
          {t.advantage && (
            <>
              <Publicos {...audProps} tom={azul} icon={UserPlus} title="Incluir Públicos Personalizados" info={incluirInfo} field="customAudienceIds" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Box className={cn("space-y-2", azul)}>
                  <Titulo icon={Users}>Faixa Etária Sugerida</Titulo>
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
          {interesses}
          {excluirInteresses}
        </Recolhivel>

        <Box className={cn("flex flex-wrap items-center justify-between gap-3", neutra)}>
          <div className="min-w-0">
            <span className="block text-[13px] font-semibold">Alcance estimado</span>
            <span className="block text-[11px] text-muted-foreground">Calcule o alcance estimado desta segmentação antes de publicar (primeira conta selecionada).</span>
            {alcance?.text && <span className="mt-1 block text-sm font-medium" role="status">{alcance.text}</span>}
            {alcance?.error && <span className="mt-1 block text-sm text-destructive" role="alert">{alcance.error}</span>}
            {reach && !alcance && <span className="mt-1 block text-xs text-muted-foreground">A segmentação mudou; calcule de novo.</span>}
          </div>
          <Button type="button" size="sm" variant="outline" disabled={!first || alcance?.busy} onClick={() => void calcular()}><RefreshCw className={alcance?.busy ? "animate-spin" : ""} /> {alcance?.busy ? "Calculando…" : "Calcular alcance"}</Button>
        </Box>
      </Section>

      <section className="rounded-[14px] border border-border bg-card">
        <button type="button" aria-expanded={advOpen} onClick={() => setAdvOpen(!advOpen)} className="flex h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-4 text-left text-[16px] font-semibold leading-6">
          Configurações Avançadas do Conjunto<ChevronDown className={cn("size-4 shrink-0 transition-transform duration-150", advOpen && "rotate-180")} />
        </button>
        {advOpen && (
          <div className="space-y-4 px-4 pb-4">
            <h3 className="flex items-center gap-2 text-[14px] font-medium"><Sparkles className="size-4 text-primary" />Posicionamentos</h3>
            <div className="space-y-3 rounded-[10px] border border-border bg-linear-to-r from-primary/5 to-primary/10 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-3 text-[14px] font-medium"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Sparkles className="size-5" /></span>Advantage+ Posicionamentos<Info ajuda text="Meta otimiza automaticamente onde seus anúncios aparecem" /></span>
                <Chave on={auto} label="Posicionamentos Advantage+" onChange={(v) => edit({ platforms: v ? [] : ["facebook", "instagram"] })} />
              </div>
              {!auto && (
                <div className="flex flex-wrap gap-4">
                  {PLATAFORMAS.map(([v, l]) => (
                    <label key={v} className="flex cursor-pointer items-center gap-2 text-[14px]">
                      <Caixa checked={t.platforms.includes(v)} onChange={(on) => { const p = on ? [...t.platforms, v] : t.platforms.filter((x) => x !== v); if (p.length) edit({ platforms: p }); }} />{l}
                    </label>
                  ))}
                </div>
              )}
            </div>
            {/* sistema móvel e Wi-Fi não mexem no Desktop: buildTargeting já manda só celular nesses casos */}
            <div className="space-y-3 rounded-[10px] bg-accent/30 p-3">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-muted-foreground">Dispositivos</span>
                <div className="flex flex-wrap gap-4">
                  {DEVICES.map(([v, l, Icon]) => (
                    <label key={v} className="flex cursor-pointer items-center gap-2 text-[14px]">
                      <Caixa checked={devices.includes(v)} onChange={(on) => toggleDevice(v, on)} /><Icon className="size-4" />{l}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">Sistema operacional móvel<Info ajuda text="Limita a entrega ao sistema escolhido. O padrão exibe em ambos." /></span>
                <div role="radiogroup" aria-label="Sistema operacional móvel" className="flex flex-wrap gap-4">
                  {([["all", "Android e iOS"], ["android", "Android"], ["ios", "iOS"]] as const).map(([v, l]) => (
                    <label key={v} className="flex cursor-pointer items-center gap-2 text-[14px] font-medium"><input type="radio" name="os-movel" className="size-4 cursor-pointer accent-primary" checked={(t.os ?? "all") === v} onChange={() => edit({ os: v })} />{l}</label>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-accent pt-2">
                <span className="flex items-center gap-2 text-[14px] font-medium"><Wifi className="size-4 text-muted-foreground" />Apenas Wi-Fi</span>
                <Chave on={!!t.wifiOnly} label="Apenas Wi-Fi" onChange={(v) => edit({ wifiOnly: v || undefined })} />
              </div>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

// "+ Adicionar localização" (350px): países populares sem texto; com 2+ letras busca na Meta
function Local({ lista, first, onPick, children, ...p }: { lista: Geo[]; first: string; onPick: (f: Found) => void; children: React.ReactNode; className: string; defaultOpen?: boolean; onClose?: (escolheu: boolean) => void }) {
  const op = (f: Found): Opcao => ({ value: f.key, label: f.name, sub: TIPO[f.key.split(":")[0]] ?? f.detail, on: lista.some((g) => `${g.type}:${g.key}` === f.key), f });
  return (
    <Escolher {...p} width={350} busca="Buscar país, estado, cidade..." resultados="Resultados" run={(q) => searchGeo(first, q)} mapa={op}
      grupos={[{ label: "Países populares", items: POPULARES.map(([k, name]) => op({ key: `country:${k}`, name })) }]} vazio="Nenhuma localização encontrada."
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
      <Button type="button" variant="outline" size="icon" title="Salvar preset" aria-label="Salvar preset" onClick={() => { setNome(""); setErro(null); setAberta(true); }}><Save /></Button>
      <Dialog.Root open={aberta} onOpenChange={(o) => { if (!busy) setAberta(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup initialFocus={nomeRef} className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <form onSubmit={salvar} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2 pr-6">
                <Dialog.Title className="text-lg font-semibold leading-none">Salvar Preset de Segmentação</Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">Salve a segmentação atual para reutilizar em futuras campanhas.</Dialog.Description>
              </div>
              <input ref={nomeRef} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder="Nome do preset..." aria-label="Nome do preset" className={cn(field, "w-full")} />
              {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Dialog.Close disabled={busy} className={buttonVariants({ variant: "outline" })}>Cancelar</Dialog.Close>
                <Button type="submit" disabled={!nome.trim() || busy}>{busy && <Loader2 className="animate-spin" />}Salvar</Button>
              </div>
            </form>
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

// "+ Adicionar público" (360px) + atualizar; os públicos vêm de cada conta (um grupo por conta quando há mais de uma).
// Como na referência: as fichas ficam numa linha acima dos botões, a lista continua aberta ao escolher e o escolhido fica apagado
function Publicos({ icon, title, info, tom, field: f, accounts, lk, aud, load, patch }: { icon: LucideIcon; title: string; info: string; tom: string; field: AudField; accounts: NonNullable<Draft["accounts"]>; lk: StepProps["lk"]; aud: Record<string, Found[] | string>; load: (id: string) => Promise<void>; patch: (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => void }) {
  const semConta = !accounts.length;
  const nome = (acc: string, id: string) => { const au = aud[acc]; return (Array.isArray(au) ? au.find((x) => x.key === id)?.name : undefined) ?? id; };
  const fichas = accounts.flatMap((a) => (a[f] ?? []).map((id) => ({ k: `${a.adAccountId}|${id}`, l: nome(a.adAccountId, id), icon: <Users className="size-3.5 shrink-0 text-violet-500" /> })));
  const carregar = (todas: boolean) => { for (const a of accounts) if (todas || !(a.adAccountId in aud)) void load(a.adAccountId); };
  const alternar = (k: string) => {
    const [acc, id] = k.split("|");
    const ids = accounts.find((a) => a.adAccountId === acc)?.[f] ?? [];
    patch(acc, { [f]: ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id] });
  };
  const grupos = accounts.map((a) => {
    const au = aud[a.adAccountId];
    const ids = a[f] ?? [];
    return {
      label: accounts.length > 1 ? lk.accounts.find((x) => x.id === a.adAccountId)?.name ?? a.adAccountId : "Públicos Personalizados",
      items: Array.isArray(au) ? au.map((x) => ({ value: `${a.adAccountId}|${x.key}`, label: x.name, on: ids.includes(x.key), icon: <Users className="size-3.5 shrink-0 text-violet-500" /> })) : [],
    };
  });
  const erros = [...new Set(accounts.map((a) => aud[a.adAccountId]).filter((x): x is string => typeof x === "string"))];
  const aviso = accounts.some((a) => !(a.adAccountId in aud)) ? <span className="text-muted-foreground">Carregando...</span> : erros.length ? <span role="alert" className="text-destructive">{erros.join(" ")}</span> : undefined;
  return (
    <Box className={cn("space-y-2", tom)}>
      <Titulo icon={icon}>{title}<Info ajuda text={info} /></Titulo>
      <Fichas className="gap-1.5" items={fichas} onRemove={alternar} />
      <div className="flex items-center gap-1">
        <Escolher manter className={mini} width={360} busca="Buscar públicos..." grupos={grupos} aviso={aviso} vazio="Nenhum público encontrado." disabled={semConta} title={semConta ? "Selecione uma conta no passo Campanha." : undefined} onOpen={() => carregar(false)} onPick={(o) => alternar(o.value)}>
          <Plus />Adicionar público
        </Escolher>
        <Balao text="Atualizar lista de públicos do Meta">
          <button type="button" aria-label="Atualizar lista de públicos do Meta" disabled={semConta} onClick={() => carregar(true)} className={cn(mini, "w-7 justify-center px-0 [&_svg]:size-3.5")}><RefreshCw /></button>
        </Balao>
      </div>
    </Box>
  );
}
