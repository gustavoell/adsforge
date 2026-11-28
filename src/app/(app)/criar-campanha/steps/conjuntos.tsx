"use client";
import { AppWindow, ArrowDown, ArrowUp, ChartColumn, Check, CircleDollarSign, Crosshair, Eye, Film, Folder, ImageIcon, CircleAlert, Info, LayoutGrid, Lock, MousePointerClick, PlayCircle, Plus, RefreshCw, Target, Trash2, Wand2, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { propagatePixel, groupsOf } from "@/lib/bulk/plan";
import { MAX_ADS_PER_JOB } from "@/lib/bulk/schema";
import { currencySymbol, structureSummary } from "@/lib/bulk/wizard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { recarregarPixels } from "../actions";
import type { Draft, PixelOpt, StepProps } from "../types";
import { Agendamento, Bolinha, comTermino } from "./agendamento";
import { ListaBusca } from "./lista-busca";
import { NomenclaturaModal } from "./nomenclatura";
import { PublicoSections } from "./publico";
import { field, Field, GerarButton, InfoTip, Section, Switch } from "./ui";
import { Box, Lbl, Selo } from "./c3";
import { Select } from "@/components/app/select";

const DIST: [string, LucideIcon, string][] = [["CAMPAIGN", Folder, "Campanha"], ["ADSET", LayoutGrid, "Conjunto"], ["AD", AppWindow, "Anúncio"]];
// custom_event_type da Meta, com os nomes da referência
const EVENTOS_LEADS: [string, string][] = [["LEAD", "Lead"], ["CONTACT", "Contato"], ["COMPLETE_REGISTRATION", "Cadastro completo"], ["SCHEDULE", "Agendamento"], ["SUBMIT_APPLICATION", "Envio de inscrição"], ["SUBSCRIBE", "Assinar"], ["START_TRIAL", "Iniciar teste gratuito"], ["SEARCH", "Buscar"], ["CONTENT_VIEW", "Visualizar conteúdo"], ["FIND_LOCATION", "Busca de localização"]];
const EVENTOS: [string, string][] = [["PURCHASE", "Compra"], ["COMPLETE_REGISTRATION", "Cadastro completo"], ["ADD_TO_CART", "Adicionar ao carrinho"], ["INITIATED_CHECKOUT", "Iniciar finalização de compra"], ["ADD_PAYMENT_INFO", "Adicionar informação de pagamento"], ["ADD_TO_WISHLIST", "Adicionar à lista de desejos"], ["SUBSCRIBE", "Assinar"], ["START_TRIAL", "Iniciar teste gratuito"], ["SEARCH", "Buscar"], ["CONTENT_VIEW", "Visualizar conteúdo"], ["DONATE", "Doar"]];
const ATTR_PADRAO = { click: 7, view: 1, engagedView: 0 } as const; // atribuição ausente = padrão da Meta
const MAX_QTD = 250;
const MIDIAS_INFO = (
  <ul className="ml-3.5 list-disc space-y-1 text-left">
    <li><strong>O que faz:</strong> divide as mídias selecionadas em blocos e dá um bloco diferente para cada conjunto, em vez de repetir todas as mídias em todos.</li>
    <li><strong>Quantos conjuntos:</strong> o número é calculado a partir das mídias selecionadas e de quantas você quer por conjunto.</li>
    <li><strong>Enquanto estiver ligado:</strong> a distribuição de criativos fica travada em <strong>Por Anúncio</strong>, porque é ela que permite dar uma mídia diferente a cada anúncio.</li>
  </ul>
);
const MAX_ADS_CAMPANHA = 250;
const pl = (v: number, um: string, varios: string) => `${v} ${v === 1 ? um : varios}`;
// divisão automática: blocos de k mídias na ordem da seleção, gravados em ui.groupOf (o formato de sempre)
const autoOf = (sel: string[], k: number) => Object.fromEntries(sel.map((id, i) => [id, Math.floor(i / k) + 1]));
// k da divisão automática que gera exatamente estes grupos; null = grupos montados à mão
const kDe = (sel: string[], g: Record<string, number>) => {
  if (!sel.length) return 1;
  for (let k = 1; k <= sel.length; k++) if (sel.every((id, i) => (g[id] ?? 1) === Math.floor(i / k) + 1)) return k;
  return null;
};

export function Conjuntos(props: StepProps) {
  const { cfg, set, ui, setUI, lk } = props;
  const accounts = cfg.accounts ?? [];
  const ex = cfg.existingCampaign;
  const nivel = cfg.creativeLevel ?? "AD";
  const sel = cfg.creatives ?? [];
  const n = sel.length;
  const grupos = nivel === "GROUPS";
  const gs = grupos ? groupsOf(sel, ui.groupOf) : [];
  const resumo = structureSummary(cfg, grupos ? gs : undefined);
  const first = accounts[0]?.adAccountId ?? "";
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const mode = ex?.budgetMode ?? budget.mode;
  const currencies = [...new Set(accounts.map((a) => lk.accounts.find((x) => x.id === a.adAccountId)?.currency).filter((c): c is string => !!c))];
  const precisaPixel = cfg.objective === "OUTCOME_SALES" || cfg.objective === "OUTCOME_LEADS";
  const vendas = cfg.objective === "OUTCOME_SALES";
  const valor = vendas && cfg.performanceGoal === "VALUE";
  const roas = cfg.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS";
  const teto = cfg.bidStrategy === "COST_CAP" || cfg.bidStrategy === "LOWEST_COST_WITH_BID_CAP";
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };

  // nome do conjunto: "Gerar" abre o montador de nomes (presets e variáveis), como no passo Campanha
  const [nom, setNom] = useState({ id: 0, open: false });

  // pixels recarregados da Meta por conta (sobrepõem a lista vinda do servidor)
  const [pix, setPix] = useState<Record<string, PixelOpt[]>>({});
  const [pixMsg, setPixMsg] = useState<string | null>(null);
  const [pixBusy, setPixBusy] = useState(false);
  const pixelsOf = (id: string) => pix[id] ?? lk.pixels.filter((p) => p.adAccountId === id);
  const sincronizar = async () => {
    setPixBusy(true);
    const rs = await Promise.all(accounts.map(async (a) => [a.adAccountId, await recarregarPixels(a.adAccountId)] as const));
    setPixBusy(false);
    setPix((p) => ({ ...p, ...Object.fromEntries(rs.flatMap(([id, r]) => (r.ok ? [[id, r.pixels.map((x) => ({ adAccountId: id, ...x }))]] : []))) }));
    const erro = rs.find(([, r]) => !r.ok)?.[1];
    setPixMsg(erro && !erro.ok ? erro.error : "Pixels atualizados.");
  };
  const escolherPixel = (id: string, v: string) => set({ accounts: propagatePixel(accounts, (x) => pixelsOf(x).map((p) => p.fbPixelId), id, v || undefined) });
  const configurados = accounts.filter((a) => a.pixelId).length;

  const att = cfg.attribution ?? ATTR_PADRAO;
  const setAtt = (p: Partial<typeof ATTR_PADRAO> | Record<string, number>) => set({ attribution: { ...att, ...p } as Draft["attribution"] });
  const temVideo = sel.some((id) => lk.media.find((m) => m.id === id)?.kind === "video"); // Engaged-view só vale para vídeo

  // mídias diferentes por conjunto: divisão automática (blocos de k) ou grupos montados à mão; o que vale é ui.groupOf
  const [modo, setModo] = useState<"auto" | "manual">(() => (kDe(sel, ui.groupOf) ? "auto" : "manual"));
  const [k, setK] = useState<number | undefined>(() => kDe(sel, ui.groupOf) ?? 1);
  const auto = modo === "auto";
  const mudaK = (v?: number) => { setK(v); if (v) setUI({ groupOf: autoOf(sel, v) }); };
  // ao desligar volta a distribuição de antes (como na referência)
  const antes = useRef<Draft["creativeLevel"]>(nivel === "GROUPS" ? "AD" : nivel);
  const ligarMidias = (v: boolean) => { if (v) antes.current = nivel; set({ creativeLevel: v ? "GROUPS" : antes.current ?? "AD" }); if (v) { setModo("auto"); mudaK(1); } };

  // contas dos textos de ajuda (por conta, mesmo sem conta escolhida)
  const cpc = cfg.campaignsPerCreative ?? 0, cc = cfg.campaignCount ?? 0, spc = cfg.adSetsPerCampaign ?? 0, apc = cfg.adsPerCreative ?? 0;
  const G = gs.length;
  const maior = Math.max(0, ...gs.map((g) => g.length));
  const hintConj = grupos
    ? `${auto ? `${pl(n, "mídia", "mídias")} em blocos de ${k ?? 0}` : pl(G, "grupo", "grupos")} × ${spc} = ${pl(G * spc, "conjunto", "conjuntos")}`
    : nivel === "ADSET" && n >= 2 ? `${spc} × ${n} Criativos = ${pl(spc * n, "conjunto", "conjuntos")}` : undefined;
  const hintAds = grupos
    ? `até ${maior} × ${apc} = ${pl(maior * apc, "anúncio", "anúncios")} por conjunto${auto ? "" : ", no maior grupo"}`
    : nivel === "AD" && n >= 2 ? `${apc} × ${n} Criativos = ${pl(apc * n, "anúncio", "anúncios")}` : undefined;
  const conta: Record<string, string> = { CAMPAIGN: `${n} × ${cpc} camp.`, ADSET: `${n * spc} Conjuntos × ${pl(apc, "anúncio", "anúncios")}`, AD: grupos ? `Conjuntos × até ${maior * apc} Anúncios` : `Conjuntos × ${n * apc} Anúncios` };
  const faixa: Record<string, string> = { CAMPAIGN: `${n * cpc} campanhas, cada uma com 1 criativo isolado`, ADSET: `${n * spc} conjuntos, cada um com 1 criativo diferente`, AD: grupos ? `Cada conjunto terá até ${pl(maior * apc, "anúncio", "anúncios")} (${apc} por criativo do bloco)` : `Cada conjunto terá ${pl(n * apc, "anúncio", "anúncios")} (${apc} por criativo)` };
  const porCampanha = resumo && resumo.campaigns ? Math.ceil(resumo.ads / resumo.campaigns) : 0;
  // prévia: conjuntos de UMA campanha, na ordem do planShape (conjunto i recebe o grupo i % G)
  const nums = [...new Set(sel.map((id) => ui.groupOf[id] ?? 1))].sort((a, b) => a - b);
  const blocos = G ? Array.from({ length: G * spc }, (_, i) => i % G) : [];
  const adsPrevia = blocos.reduce((s, gi) => s + gs[gi].length * apc, 0);
  const nomeMidia = (id: string) => lk.media.find((m) => m.id === id)?.name ?? id;

  // evento de conversão (global no config): no cartão da conta quando há uma só, senão abaixo das contas
  const padrao = cfg.objective === "OUTCOME_LEADS" ? "Lead" : "Compra";
  const eventos = cfg.objective === "OUTCOME_LEADS" ? EVENTOS_LEADS : EVENTOS;
  const evento = precisaPixel && !valor && (
    <div className="space-y-1.5">
      <span className="flex items-center gap-1.5 text-xs font-medium"><Crosshair className="size-4 text-teal-400" />Evento de conversão<InfoTip text="Associado ao Pixel selecionado" /></span>
      <ListaBusca label="Evento de conversão" value={cfg.conversionEvent ?? ""} onChange={(v) => set({ conversionEvent: v || undefined })} placeholder={`${padrao} (padrão)`} busca="Pesquisar por nome..." icon={Crosshair} iconClass="text-teal-400" iconVazio width={320}
        grupos={[{ fixo: true, items: [{ value: "", label: `${padrao} (padrão)` }] }, { label: "Eventos padrão", items: eventos.map(([value, label]) => ({ value, label })) }, { fixo: true, label: "Conversões personalizadas", items: [] }]} />
    </div>
  );

  return (
    <div className="space-y-3">
      {!first && <p className="rounded-lg border border-amber-500/50 p-3 text-sm">Selecione ao menos uma conta no passo Campanha para buscar locais e interesses.</p>}

      <Section title="Configuração da Estrutura">
        {n >= 2 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium">Distribuição dos Criativos<InfoTip text="Por Campanha isola cada criativo em uma campanha própria. Por Conjunto isola cada criativo em um conjunto próprio. Por Anúncio deixa todos os criativos dentro do mesmo conjunto." /></span>
              <span className="rounded-full bg-[#ea5153] px-2 text-[10px] font-medium text-white">{n} Criativos</span>
            </div>
            <div role="radiogroup" aria-label="Distribuição dos Criativos" className="grid gap-2 sm:grid-cols-3">
              {DIST.filter(([v]) => !(ex && v === "CAMPAIGN")).map(([v, Icon, t]) => {
                const on = nivel === v || (grupos && v === "AD");
                return (
                  <button key={v} type="button" role="radio" aria-checked={on} aria-disabled={grupos || undefined} tabIndex={grupos ? -1 : undefined} onClick={() => !grupos && set({ creativeLevel: v as Draft["creativeLevel"] })} className={cn("flex items-start gap-2 rounded-[10px] border p-3 text-left transition-colors", grupos ? "pointer-events-none cursor-not-allowed" : "hover:border-primary/50", on ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border", grupos && !on && "bg-muted/30 opacity-60")}>
                    <Bolinha on={on} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-medium">{grupos && <Lock className="size-3.5 shrink-0 text-muted-foreground" />}<Icon className="size-3.5 text-primary" />{t}</span>
                      <span className="block text-[11px] text-muted-foreground">{conta[v]}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {grupos && <span className="sr-only">Com este recurso ligado, a distribuição de criativos fica travada em Por Anúncio.</span>}
            <p className="flex items-center gap-2 rounded-[8px] border border-green-400/20 bg-green-400/10 p-2 text-xs text-green-400"><Info className="size-3.5 shrink-0" />{faixa[grupos ? "AD" : nivel]}</p>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-border p-3">
          <span className="flex items-center gap-1.5 text-xs font-medium"><LayoutGrid className="size-4 text-primary" />Mídias diferentes por conjunto<InfoTip text={MIDIAS_INFO} label="Sobre mídias diferentes por conjunto" /></span>
          <Switch on={grupos} onChange={ligarMidias} label="Mídias diferentes por conjunto" />
        </div>
        <div className={cn("grid gap-3", grupos && auto ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
          {/* com campanha existente o campo fica travado em 1 (os conjuntos entram nela) */}
          <Qtd label={n <= 1 || nivel === "CAMPAIGN" ? "Campanhas/Criativo" : "Campanhas"} disabled={!!ex} v={ex ? 1 : nivel === "CAMPAIGN" ? cfg.campaignsPerCreative : cfg.campaignCount} on={(v) => set(nivel === "CAMPAIGN" ? { campaignsPerCreative: v } : { campaignCount: v })} hint={`= ${ex ? 1 : nivel === "CAMPAIGN" ? cpc * n : cc} camp.`} />
          <Qtd label="Conjuntos/Campanha" v={cfg.adSetsPerCampaign} on={(v) => set({ adSetsPerCampaign: v })} sugerido={nivel === "ADSET" && n >= 2} hint={hintConj} />
          <Qtd label="Anúncios/Conjunto" v={cfg.adsPerCreative} on={(v) => set({ adsPerCreative: v })} sugerido={nivel === "AD" && n >= 2} hint={hintAds} />
          {grupos && auto && <Qtd label="Mídias/Conjunto" roxo info="Quantas mídias distintas cada conjunto recebe. O número de conjuntos é calculado automaticamente a partir deste valor e da quantidade de mídias selecionadas." v={k} on={mudaK} max={Math.max(1, n)} />}
        </div>
        {porCampanha > MAX_ADS_CAMPANHA && <p role="alert" className="flex items-center gap-2 rounded-[8px] border border-red-800 bg-red-900/20 p-2 text-xs"><CircleAlert className="size-3.5 shrink-0 text-red-400" /><span className="text-red-300">{porCampanha.toLocaleString("pt-BR")} anúncios por campanha • Excede limite de {MAX_ADS_CAMPANHA}</span></p>}
        {resumo && resumo.ads > MAX_ADS_PER_JOB && <p role="alert" className="text-xs text-destructive">Este lote teria {resumo.ads} anúncios; o limite por envio é {MAX_ADS_PER_JOB}.</p>}
        {grupos && !n && <p className="text-xs text-muted-foreground">Selecione criativos no passo 1 para distribuir entre os conjuntos.</p>}
        {grupos && !!n && (
          <>
            <div className="space-y-1.5">
              <span className="block text-xs font-medium">Como dividir as mídias</span>
              <div role="radiogroup" aria-label="Como dividir as mídias" className="grid gap-2 sm:grid-cols-2">
                {([["auto", "Divisão automática", "Blocos do mesmo tamanho, na ordem da seleção."], ["manual", "Montar os grupos", "Você escolhe quais mídias vão em cada conjunto, e cada grupo pode ter um tamanho diferente."]] as const).map(([v, t, d]) => (
                  <button key={v} type="button" role="radio" aria-checked={modo === v} onClick={() => { setModo(v); if (v === "auto") mudaK(k ?? 1); }} className="flex cursor-pointer items-start gap-2 rounded-[8px] border border-border p-2 text-left">
                    <Bolinha on={modo === v} />
                    <span><span className="block text-xs font-medium">{t}</span><span className="block text-[10px] text-muted-foreground">{d}</span></span>
                  </button>
                ))}
              </div>
            </div>
            {!auto && <Grupos sel={sel} groupOf={ui.groupOf} setUI={setUI} set={set} media={lk.media} apc={apc} />}
            <div className="space-y-3 rounded-[10px] border border-border bg-card/50 p-3">
              <p className="text-sm font-medium">Prévia da distribuição por conjunto</p>
              <p className="text-xs text-muted-foreground">{auto ? `${pl(n, "mídia", "mídias")} em blocos de até ${k ?? 0}` : pl(G, "grupo", "grupos")}, formando {pl(blocos.length, "conjunto", "conjuntos")} com {pl(adsPrevia, "anúncio", "anúncios")} no total.</p>
              <p className="font-mono text-xs">{hintConj}</p>
              <ul className="space-y-1 rounded-[8px] border border-border p-2 text-xs">
                {blocos.slice(0, 50).map((gi, i) => (
                  <li key={i}>Conjunto {i + 1}{!auto && ` (grupo ${nums[gi]})`}: {pl(gs[gi].length * apc, "anúncio", "anúncios")}{auto ? `, ${gs[gi].length === 1 ? "mídia" : "mídias"} ${gs[gi].map((id) => sel.indexOf(id) + 1).join(", ")}` : ` com ${gs[gi].map(nomeMidia).join(", ")}`}</li>
                ))}
                {blocos.length > 50 && <li className="text-muted-foreground">+ {blocos.length - 50} conjuntos</li>}
              </ul>
            </div>
          </>
        )}
      </Section>

      {/* com campanha existente o tipo é o dela e, se for CBO, o valor também (campos travados) */}
      <Section title="Orçamento">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={`${mode === "CBO" ? "Orçamento da Campanha" : "Orçamento/Conjunto"} (${currencies.map((c) => currencySymbol(c)).join("/") || currencySymbol()}) *`}>
            <Valor className={cn(field, mode === "CBO" ? "w-40" : "w-[293px]")} disabled={ex?.budgetMode === "CBO"} value={ex?.budgetMode === "CBO" ? undefined : budget.amount} onChange={(v) => set({ budget: { ...budget, amount: v as number } })} />
          </Field>
          <Select aria-label="Tipo de orçamento" disabled={!!ex} className={`${field} w-[100px]`} value={ex ? (ex.lifetime ? "lifetime" : "daily") : budget.type} onChange={(e) => { const type = e.target.value as "daily" | "lifetime"; set({ budget: { ...budget, type }, ...(type === "lifetime" && !cfg.schedule?.end ? { schedule: comTermino(cfg.schedule) } : type === "daily" && cfg.schedule?.hours ? { schedule: { ...cfg.schedule, hours: undefined } } : {}) }); }}>
            <option value="daily">Diário</option><option value="lifetime">Vitalício</option>
          </Select>
        </div>
        {currencies.length > 1 && <p className="text-xs text-amber-500">Há contas em moedas diferentes ({currencies.join(", ")}): o mesmo número vale em cada moeda (ex.: 50 = R$ 50 e US$ 50), sem conversão.</p>}
      </Section>

      <Section title="Nome do Conjunto" info="Modelo do nome de cada conjunto; aceita variáveis como {conjunto_n}. Gerar abre o montador de nomes.">
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Nome do conjunto" placeholder="Digite aqui" className={cn(field, "h-[39px] min-w-0 grow basis-48 bg-background px-2 font-mono text-[13px]")} value={naming.adset} onChange={(e) => set({ naming: { ...naming, adset: e.target.value } })} />
          <GerarButton onClick={() => setNom((x) => ({ id: x.id + 1, open: true }))}><Wand2 /> Gerar</GerarButton>
        </div>
        <NomenclaturaModal key={nom.id} open={nom.open} level="adset" cfg={cfg} lk={lk} onClose={() => setNom((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
      </Section>

      <Section title="Pixel de Conversão" icon={ChartColumn} iconClassName="size-4 text-foreground"
        right={<Button type="button" size="sm" variant="outline" className="gap-1.5 text-xs" disabled={pixBusy || !accounts.length} onClick={() => void sincronizar()}><RefreshCw className={pixBusy ? "animate-spin" : ""} /> Sincronizar</Button>}>
        {pixMsg && <p role="status" className="text-xs text-muted-foreground">{pixMsg}</p>}
        {vendas && (
          <div className="space-y-2">
            <span className="flex items-center gap-1.5 text-sm font-medium"><Target className="size-4 text-primary" />Meta de Performance<InfoTip text="Maximizar Conversões: Otimiza para o maior número de conversões Maximizar Valor das Conversões: Otimiza para o maior valor total de conversão, não apenas o número" /></span>
            <div role="radiogroup" aria-label="Meta de Performance" className="space-y-2">
              <Meta on={!valor} disabled={roas} hint={roas ? "Indisponível com ROAS mínimo." : undefined} onClick={() => set({ performanceGoal: "CONVERSIONS" })} icon={Target} title="Maximizar Conversões" badge="Recomendado" />
              {vendas && <Meta on={valor} disabled={teto} hint={teto ? "Indisponível com custo-alvo ou lance máximo; mude a estratégia no passo Campanha." : undefined} onClick={() => set({ performanceGoal: "VALUE" })} icon={CircleDollarSign} title="Maximizar Valor das Conversões" sub={valor ? "Requer um pixel com evento de compra que envie valor" : undefined} />}
            </div>
            {valor && <p className="flex items-start gap-2 rounded-[8px] bg-muted/50 p-2 text-xs"><Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />Selecione um pixel com evento de compra que envie valor para otimizar por valor.</p>}
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-medium">Pixel por Conta<InfoTip text="💡 Ao selecionar um pixel, ele será auto-selecionado nas outras contas" /></span>
          <span className="text-[10px] tabular-nums text-muted-foreground">{configurados}/{accounts.length} configurados</span>
        </div>
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta selecionada.</p>}
        <ul className="space-y-2">
          {accounts.map((a) => {
            const info = lk.accounts.find((x) => x.id === a.adAccountId);
            const nome = info?.name ?? a.adAccountId;
            const itens = [...(precisaPixel ? [] : [{ value: "", label: "Sem pixel" }]), ...pixelsOf(a.adAccountId).map((p) => ({ value: p.fbPixelId, label: p.name, sub: p.fbPixelId }))];
            return (
              <li key={a.adAccountId} className="flex flex-col gap-2 rounded-[8px] border border-border bg-muted/20 px-3 py-2">
                <div className="min-w-0"><span className="block truncate text-sm font-medium">{nome}</span><span className="block font-mono text-[10px] text-muted-foreground">ID {info?.fbId?.replace(/^act_/, "") ?? "—"}</span></div>
                <ListaBusca label={`Pixel de ${nome}`} value={a.pixelId ?? ""} onChange={(v) => escolherPixel(a.adAccountId, v)} placeholder={precisaPixel ? "Selecione (obrigatório)" : "Sem pixel"} busca="Pesquisar por nome ou ID..." icon={ChartColumn} iconClass="text-purple-600" checkClass="size-3.5 text-purple-500" vazio="Nenhum pixel disponível" grupos={[{ items: itens }]} />
                {accounts.length === 1 && a.pixelId && evento}
              </li>
            );
          })}
        </ul>
        {accounts.length > 1 && configurados > 0 && evento}
      </Section>

      {precisaPixel && (
        <Section title="Configurações de Atribuição" icon={ChartColumn} iconClassName="size-4 text-foreground" info="A janela de atribuição define o período em que conversões são atribuídas aos anúncios."
          right={<Selo>{valor ? "Maximizar Valor" : "Maximizar Conversões"}</Selo>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Janela icon={MousePointerClick} label="Click-through" value={att.click} opts={[[1, "1 dia"], [7, "7 dias"]]} on={(v) => setAtt({ click: v })} />
            <Janela icon={Eye} label="View-through" value={att.view} opts={[[1, "1 dia"], [0, "Nenhum"]]} on={(v) => setAtt({ view: v })} />
            <Janela icon={PlayCircle} label="Engaged-view" disabled={!temVideo} value={att.engagedView} opts={[[0, "Nenhum"], [1, "1 dia"]]} on={(v) => setAtt({ engagedView: v })} />
          </div>
        </Section>
      )}

      <Agendamento cfg={cfg} set={set} contaTz={lk.accounts.find((x) => x.id === first)?.timezone} />
      <PublicoSections {...props} />
    </div>
  );
}

// quantidade em texto, sem setas: só dígitos; ao sair fica entre 1 e o máximo (250), sem aviso, como na referência
function Qtd({ label, v, on, hint, sugerido, info, roxo, disabled, max = MAX_QTD }: { label: string; v?: number; on: (v?: number) => void; hint?: string; sugerido?: boolean; info?: string; roxo?: boolean; disabled?: boolean; max?: number }) {
  return (
    <div>
      <Lbl>
        <span className={cn("inline-flex items-center gap-1", roxo && "text-purple-400")}>
          {label}{info && <InfoTip text={info} />}
          {sugerido && <span className="rounded-full border border-border bg-background px-1 text-[9px] font-medium text-foreground">Sugerido: 1</span>}
        </span>
      </Lbl>
      {/* como na referência, texto com qualquer caractere que não seja dígito (inclusive colar "1e5") é recusado inteiro */}
      <input type="text" inputMode="numeric" aria-label={label} disabled={disabled} className={cn(field, "w-full py-1", roxo && "border-purple-500/40 bg-purple-500/10")} value={v ?? ""}
        onChange={(e) => { const d = e.target.value; if (/\D/.test(d)) return; on(d ? Number(d) : undefined); }}
        onBlur={() => { const c = Math.min(max, Math.max(1, v || 1)); if (c !== v) on(c); }} />
      {hint && <span className="mt-1 block text-[10px] text-muted-foreground">{hint}</span>}
    </div>
  );
}

// valor em texto: dígitos e vírgula/ponto ("12,5" vira 12.5), sem símbolo nem milhar; abaixo de 1 vira 1 ao sair
function Valor({ value, onChange, className, disabled }: { value?: number; onChange: (v?: number) => void; className?: string; disabled?: boolean }) {
  const [txt, setTxt] = useState(value ? String(value) : "");
  const shown = (Number(txt) || 0) === (value ?? 0) ? txt : String(value ?? ""); // valor trocado por fora (preset, rascunho) vence o texto
  const muda = (raw: string) => {
    const [a, ...b] = raw.replace(/,/g, ".").replace(/[^0-9.]/g, "").split(".");
    const t = b.length ? `${a}.${b.join("")}` : a;
    setTxt(t);
    onChange(t && !Number.isNaN(Number(t)) ? Number(t) : undefined);
  };
  return <input type="text" inputMode="decimal" placeholder="Mín: 1" disabled={disabled} className={className} value={shown} onChange={(e) => muda(e.target.value)} onBlur={() => { if (value !== undefined && value < 1) { setTxt("1"); onChange(1); } }} />;
}

// cartão da Meta de Performance: marcador azul cheio com ✓, ícone, selo verde e texto de requisito
function Meta({ on, onClick, disabled, hint, icon: Icon, title, badge, sub }: { on: boolean; onClick: () => void; disabled?: boolean; hint?: string; icon: LucideIcon; title: string; badge?: string; sub?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} title={hint} onClick={onClick} className={cn("flex w-full items-start gap-3 rounded-[10px] border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50", on ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
      <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border", on ? "border-primary bg-primary text-white" : "border-muted-foreground/40")}>{on && <Check className="size-2.5" strokeWidth={3} />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-medium"><Icon className="size-4 shrink-0 text-primary" />{title}{badge && <span className="rounded-full bg-green-400/10 px-1.5 py-0.5 text-[9px] font-medium text-green-400">{badge}</span>}</span>
        {sub && <span className="mt-1 block text-[10px] text-muted-foreground">{sub}</span>}
      </span>
    </button>
  );
}

function Janela({ icon: Icon, label, value, opts, on, disabled }: { icon: LucideIcon; label: string; value: number; opts: [number, string][]; on: (v: number) => void; disabled?: boolean }) {
  return (
    <Box className={cn("space-y-2 border-border bg-card", disabled && "opacity-50")}>
      <span className="flex items-center gap-1.5 text-xs font-medium"><Icon className="size-4 text-primary" />{label}</span>
      <Select aria-label={label} disabled={disabled} className={`${field} w-full disabled:opacity-100`} value={value} onChange={(e) => on(Number(e.target.value))}>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </Box>
  );
}

// "Montar os grupos": cada grupo vira um conjunto; em "Ordem da seleção" dá para subir/descer (a ordem vale para os nomes)
function Grupos({ sel, groupOf, setUI, set, media, apc }: { sel: string[]; groupOf: Record<string, number>; setUI: StepProps["setUI"]; set: StepProps["set"]; media: StepProps["lk"]["media"]; apc: number }) {
  const byId = new Map(media.map((m) => [m.id, m]));
  const g = (id: string) => groupOf[id] ?? 1;
  const [qtd, setQtd] = useState(() => Math.max(1, ...sel.map((id) => groupOf[id] ?? 1)));
  const [porNome, setPorNome] = useState(true);
  const total = Math.max(qtd, ...sel.map(g));
  const nome = (id: string) => byId.get(id)?.name ?? id;
  const linhas = porNome ? [...sel].sort((a, b) => nome(a).localeCompare(nome(b), "pt-BR", { numeric: true })) : sel;
  const move = (i: number, d: number) => { const next = [...sel]; [next[i], next[i + d]] = [next[i + d], next[i]]; set({ creatives: next }); };
  // tira o grupo r: as mídias dele vão para o grupo 1 e os grupos depois dele descem um número
  const remover = (r: number) => { setUI({ groupOf: Object.fromEntries(sel.map((id) => [id, g(id) === r ? 1 : g(id) > r ? g(id) - 1 : g(id)])) }); setQtd(total - 1); };
  return (
    <div className="space-y-3 rounded-[10px] border border-border bg-card/50 p-3">
      <div className="space-y-1">
        <p className="text-sm font-medium">Grupos de mídias</p>
        <p className="text-xs text-muted-foreground">Cada grupo vira um conjunto. Escolha o grupo de cada mídia no seletor ao lado dela.</p>
      </div>
      <Button type="button" variant="outline" className="h-8 px-2.5 text-sm" onClick={() => setQtd(total + 1)}><Plus />Adicionar grupo</Button>
      <ul className="flex flex-wrap gap-1.5">
        {Array.from({ length: total }, (_, i) => i + 1).map((gn) => {
          const c = sel.filter((id) => g(id) === gn).length;
          return (
            <li key={gn} className="flex items-center gap-1 rounded-[8px] border border-border px-2 py-1 text-xs">
              Grupo {gn}: {pl(c, "mídia", "mídias")}, {pl(c * apc, "anúncio", "anúncios")} no conjunto
              <button type="button" aria-label={`Remover grupo ${gn}`} disabled={total === 1} onClick={() => remover(gn)} className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-destructive disabled:pointer-events-none disabled:opacity-40"><Trash2 className="size-3.5" /></button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">Ordenar a lista:</span>
        {([[true, "Nome, em ordem crescente"], [false, "Ordem da seleção"]] as const).map(([v, t]) => (
          <button key={t} type="button" aria-pressed={porNome === v} onClick={() => setPorNome(v)} className={cn("h-8 rounded-[8px] px-2.5 font-medium transition-colors", porNome === v ? "bg-[#ea5153] text-white" : "bg-transparent hover:bg-accent")}>{t}</button>
        ))}
      </div>
      <ul className="space-y-1.5">
        {linhas.map((id) => {
          const m = byId.get(id);
          const i = sel.indexOf(id);
          return (
            <li key={id} className="flex items-center gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-muted text-muted-foreground">{m?.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt="" className="size-full object-cover" /> : m?.kind === "video" ? <Film className="size-4" /> : <ImageIcon className="size-4" />}</span>
              <span className="min-w-0 flex-1 truncate text-xs">{nome(id)}</span>
              {!porNome && (
                <>
                  <Button type="button" size="icon-xs" variant="outline" aria-label={`Subir ${nome(id)}`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                  <Button type="button" size="icon-xs" variant="outline" aria-label={`Descer ${nome(id)}`} disabled={i === sel.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                </>
              )}
              <Select aria-label={`Grupo de ${nome(id)}`} className={`${field} w-36 text-xs`} value={g(id)} onChange={(e) => setUI({ groupOf: { ...groupOf, [id]: Number(e.target.value) } })}>
                {Array.from({ length: total }, (_, j) => <option key={j} value={j + 1}>Grupo {j + 1}</option>)}
              </Select>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
