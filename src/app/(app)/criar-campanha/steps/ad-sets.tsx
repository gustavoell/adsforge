"use client";
import { ArrowDown, ArrowUp, CircleAlert, Film, ImageIcon, Lock, Plus, Trash2 } from "lucide-react";
import { IconAlertTriangle, IconBrowserCheck, IconChartBar, IconCheck, IconChevronDown, IconCircleCheck, IconClick, IconCoin, IconEye, IconFolder, IconInfoCircle, IconLayoutGrid, IconPlayerPlay, IconRefresh, IconTarget, IconTargetArrow, IconWand } from "@/components/icons/tabler";
import { useRef, useState } from "react";
import { propagatePixel, groupsOf } from "@/lib/bulk/plan";
import { MAX_ADS_PER_JOB } from "@/lib/bulk/schema";
import { currencySymbol, needsPixel, relativeLabel, structureSummary } from "@/lib/bulk/wizard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { reloadPixels } from "../actions";
import type { AccountOpt, Draft, PixelOpt, StepProps } from "../types";
import { Schedule, RadioDot, withEnd } from "./schedule";
import { SearchList } from "./search-list";
import { NamingModal } from "./naming";
import { AudienceSections } from "./audience";
import { field, GenerateButton, InfoTip, NameField, Section, Switch } from "./ui";
import { Box, Lbl, Badge } from "./c3";
import { Select } from "@/components/app/select";

const DIST: [string, React.ComponentType<{ className?: string }>, string][] = [["CAMPAIGN", IconFolder, "Campanha"], ["ADSET", IconLayoutGrid, "Conjunto"], ["AD", IconBrowserCheck, "Anúncio"]];
// Meta's custom_event_type, with the reference's names
const LEAD_EVENTS: [string, string][] = [["LEAD", "Lead"], ["CONTACT", "Contato"], ["COMPLETE_REGISTRATION", "Cadastro completo"], ["SCHEDULE", "Agendamento"], ["SUBMIT_APPLICATION", "Envio de inscrição"], ["SUBSCRIBE", "Assinar"], ["START_TRIAL", "Iniciar teste gratuito"], ["SEARCH", "Buscar"], ["CONTENT_VIEW", "Visualizar conteúdo"], ["FIND_LOCATION", "Busca de localização"]];
const EVENTS: [string, string][] = [["PURCHASE", "Compra"], ["COMPLETE_REGISTRATION", "Cadastro completo"], ["ADD_TO_CART", "Adicionar ao carrinho"], ["INITIATED_CHECKOUT", "Iniciar finalização de compra"], ["ADD_PAYMENT_INFO", "Adicionar informação de pagamento"], ["ADD_TO_WISHLIST", "Adicionar à lista de desejos"], ["SUBSCRIBE", "Assinar"], ["START_TRIAL", "Iniciar teste gratuito"], ["SEARCH", "Buscar"], ["CONTENT_VIEW", "Visualizar conteúdo"], ["DONATE", "Doar"]];
const DEFAULT_ATTRIBUTION = { click: 7, view: 1, engagedView: 0 } as const; // missing attribution = Meta's default
const MAX_COUNT = 250;
const MEDIA_INFO = (
  <ul className="ml-3.5 list-disc space-y-1.5 text-left">
    <li><strong>O que faz:</strong> divide as mídias selecionadas em blocos e dá um bloco diferente para cada conjunto, em vez de repetir todas as mídias em todos.</li>
    <li><strong>Quantos conjuntos:</strong> o número é calculado a partir das mídias selecionadas e de quantas você quer por conjunto.</li>
    <li><strong>Enquanto estiver ligado:</strong> a distribuição de criativos fica travada em <strong>Por Anúncio</strong>, porque é ela que permite dar uma mídia diferente a cada anúncio.</li>
  </ul>
);
const MAX_ADS_PER_CAMPAIGN = 250;
const MAX_PREVIEW = 500; // shortcut: the preview lists up to 500 ad sets so the screen doesn't freeze; raise it if someone needs to see more
const pl = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
// per-ad-set spend limits (CBO only), stored in cfg.budget
type SpendLimits = { adsetSpendMin?: number; adsetSpendMax?: number };
// automatic split: blocks of k media in selection order, written to ui.groupOf (the usual format)
const autoOf = (sel: string[], k: number) => Object.fromEntries(sel.map((id, i) => [id, Math.floor(i / k) + 1]));
// the automatic split's k that produces exactly these groups; null = hand-built groups
const chunkSizeOf = (sel: string[], g: Record<string, number>) => {
  if (!sel.length) return 1;
  for (let k = 1; k <= sel.length; k++) if (sel.every((id, i) => (g[id] ?? 1) === Math.floor(i / k) + 1)) return k;
  return null;
};

export function AdSets(props: StepProps) {
  const { cfg, set, ui, setUI, lk } = props;
  const accounts = cfg.accounts ?? [];
  const ex = cfg.existingCampaign;
  const level = cfg.creativeLevel ?? "AD";
  const sel = cfg.creatives ?? [];
  const n = sel.length;
  const isGroups = level === "GROUPS";
  const gs = isGroups ? groupsOf(sel, ui.groupOf) : [];
  const summary = structureSummary(cfg, isGroups ? gs : undefined);
  const first = accounts[0]?.adAccountId ?? "";
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const mode = ex?.budgetMode ?? budget.mode;
  const currencies = [...new Set(accounts.map((a) => lk.accounts.find((x) => x.id === a.adAccountId)?.currency).filter((c): c is string => !!c))];
  const pixelRequired = needsPixel(cfg); // catalog and instant form don't need the pixel
  const isSales = cfg.objective === "OUTCOME_SALES";
  const isValue = isSales && cfg.performanceGoal === "VALUE";
  const roas = cfg.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS";
  const isCapped = cfg.bidStrategy === "COST_CAP" || cfg.bidStrategy === "LOWEST_COST_WITH_BID_CAP";
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };

  // ad set name: "Gerar" opens the name builder (presets and variables), like in the Campaign step
  const [namer, setNamer] = useState({ id: 0, open: false });

  // pixels reloaded from Meta per account (override the list coming from the server)
  const [reloadedPixels, setReloadedPixels] = useState<Record<string, PixelOpt[]>>({});
  const [pixMsg, setPixMsg] = useState<string | null>(null);
  const [pixBusy, setPixBusy] = useState(false);
  // last read of the pixels per account ("Atualizado há ..."): this Sync or the account's sync
  const [readAt, setReadAt] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const readTimeOf = (id: string, info?: AccountOpt) => readAt[id] ?? Date.parse(info?.lastSyncAt ?? "");
  const pixelsOf = (id: string) => reloadedPixels[id] ?? lk.pixels.filter((p) => p.adAccountId === id);
  const syncPixels = async () => {
    setPixBusy(true);
    const rs = await Promise.all(accounts.map(async (a) => [a.adAccountId, await reloadPixels(a.adAccountId)] as const));
    setPixBusy(false);
    const t = Date.now();
    setNow(t);
    setReadAt((m) => ({ ...m, ...Object.fromEntries(rs.flatMap(([id, r]) => (r.ok ? [[id, t]] : []))) }));
    setReloadedPixels((p) => ({ ...p, ...Object.fromEntries(rs.flatMap(([id, r]) => (r.ok ? [[id, r.pixels.map((x) => ({ adAccountId: id, ...x }))]] : []))) }));
    const failed = rs.find(([, r]) => !r.ok)?.[1];
    setPixMsg(failed && !failed.ok ? failed.error : "Pixels atualizados.");
  };
  const pickPixel = (id: string, v: string) => set({ accounts: propagatePixel(accounts, (x) => pixelsOf(x).map((p) => p.fbPixelId), id, v || undefined) });
  const configuredCount = accounts.filter((a) => a.pixelId).length;

  const att = cfg.attribution ?? DEFAULT_ATTRIBUTION;
  const setAtt = (p: Partial<typeof DEFAULT_ATTRIBUTION> | Record<string, number>) => set({ attribution: { ...att, ...p } as Draft["attribution"] });
  const hasVideo = sel.some((id) => lk.media.find((m) => m.id === id)?.kind === "video"); // Engaged-view only applies to video

  // different media per ad set: automatic split (blocks of k) or hand-built groups; ui.groupOf is what counts
  const [splitMode, setSplitMode] = useState<"auto" | "manual">(() => (chunkSizeOf(sel, ui.groupOf) ? "auto" : "manual"));
  const [k, setK] = useState<number | undefined>(() => chunkSizeOf(sel, ui.groupOf) ?? 1);
  const auto = splitMode === "auto";
  const changeK = (v?: number) => { setK(v); if (v) setUI({ groupOf: autoOf(sel, v) }); };
  // switching off restores the previous distribution (like the reference)
  const previousLevel = useRef<Draft["creativeLevel"]>(level === "GROUPS" ? "AD" : level);
  const toggleMediaSplit = (v: boolean) => { if (v) previousLevel.current = level; set({ creativeLevel: v ? "GROUPS" : previousLevel.current ?? "AD" }); if (v) { setSplitMode("auto"); changeK(1); } };

  // arithmetic for the help texts (per account, even without a chosen account)
  const cpc = cfg.campaignsPerCreative ?? 0, cc = cfg.campaignCount ?? 0, spc = cfg.adSetsPerCampaign ?? 0, apc = cfg.adsPerCreative ?? 0;
  const G = gs.length;
  const largest = Math.max(0, ...gs.map((g) => g.length));
  const adSetHint = isGroups
    ? `${auto ? `${pl(n, "mídia", "mídias")} em blocos de ${k ?? 0}` : pl(G, "grupo", "grupos")} × ${spc} = ${pl(G * spc, "conjunto", "conjuntos")}`
    : level === "ADSET" && n >= 2 ? `${spc} × ${n} Criativos = ${pl(spc * n, "conjunto", "conjuntos")}` : undefined;
  const hintAds = isGroups
    ? `até ${largest} × ${apc} = ${pl(largest * apc, "anúncio", "anúncios")} por conjunto${auto ? "" : ", no maior grupo"}`
    : level === "AD" && n >= 2 ? `${apc} × ${n} Criativos = ${pl(apc * n, "anúncio", "anúncios")}` : undefined;
  const levelCount: Record<string, string> = { CAMPAIGN: `${n} × ${cpc} camp.`, ADSET: `${n * spc} Conjuntos × ${pl(apc, "anúncio", "anúncios")}`, AD: isGroups ? `Conjuntos × até ${largest * apc} Anúncios` : `Conjuntos × ${n * apc} Anúncios` };
  const levelDetail: Record<string, string> = { CAMPAIGN: `${n * cpc} campanhas, cada uma com 1 criativo isolado`, ADSET: `${n * spc} conjuntos, cada um com 1 criativo diferente`, AD: isGroups ? `Cada conjunto terá até ${pl(largest * apc, "anúncio", "anúncios")} (${apc} por criativo do bloco)` : `Cada conjunto terá ${pl(n * apc, "anúncio", "anúncios")} (${apc} por criativo)` };
  const adsPerCampaign = summary && summary.campaigns ? Math.ceil(summary.ads / summary.campaigns) : 0;
  // preview: ad sets of ONE campaign, in planShape order (ad set i gets group i % G)
  const nums = [...new Set(sel.map((id) => ui.groupOf[id] ?? 1))].sort((a, b) => a - b);
  const blocks = G ? Array.from({ length: G * spc }, (_, i) => i % G) : [];
  const previewAds = blocks.reduce((s, gi) => s + gs[gi].length * apc, 0);
  const mediaName = (id: string) => lk.media.find((m) => m.id === id)?.name ?? id;

  // conversion event (global in the config): on the account card when there's only one, otherwise below the accounts; stays with "Maximizar Valor", like the reference,
  // but then only with Purchase: optimizing for value always goes with PURCHASE (expand.ts)
  const defaultEventLabel = cfg.objective === "OUTCOME_LEADS" ? "Lead" : "Compra";
  const events = cfg.objective === "OUTCOME_LEADS" ? LEAD_EVENTS : EVENTS;
  const eventPicker = (className?: string) => pixelRequired && (
    <div className={cn("flex flex-col gap-2", className)}>
      <span className="flex min-w-0 items-center gap-2 text-xs font-medium"><IconTargetArrow className="size-4 shrink-0 text-teal-600" /><span className="flex min-w-0 items-center">Evento de conversão<InfoTip text="Associado ao Pixel selecionado" label="Evento de conversão" /></span></span>
      <SearchList label="Selecionar conversão" value={isValue ? "" : cfg.conversionEvent ?? ""} onChange={(v) => set({ conversionEvent: v || undefined })} placeholder={`${defaultEventLabel} (padrão)`} searchPlaceholder="Pesquisar por nome..." icon={IconTargetArrow} iconClass="text-teal-600" iconWhenEmpty width={320}
        groups={[{ pinned: true, items: [{ value: "", label: `${defaultEventLabel} (padrão)` }] }, ...(isValue ? [] : [{ label: "Eventos padrão", items: events.map(([value, label]) => ({ value, label })) }, { pinned: true, label: "Conversões personalizadas", items: [] }])]} />
    </div>
  );
  const daily = ex ? !ex.lifetime : budget.type === "daily";
  // with a Default Currency in Settings the amount is typed in it and converted for each account on submit
  const inputCurrencies = lk.memberCurrency ? [lk.memberCurrency] : currencies;
  const converts = !!lk.memberCurrency && currencies.some((c) => c !== lk.memberCurrency);
  const usd = inputCurrencies.every((c) => c === "USD"); // no account counts as dollar, like the reference
  const budgetLabel = `${mode === "CBO" ? "Orçamento da Campanha" : "Orçamento/Conjunto"} (${inputCurrencies.map((c) => currencySymbol(c)).join("/") || currencySymbol()}) *`;

  return (
    <div className="space-y-3">
      {!first && <p className="rounded-lg border border-warning/50 p-3 text-sm">Selecione ao menos uma conta no passo Campanha para buscar locais e interesses.</p>}

      <Section title="Configuração da Estrutura">
        {n >= 2 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium">Distribuição dos Criativos<InfoTip text="Por Campanha isola cada criativo em uma campanha própria. Por Conjunto isola cada criativo em um conjunto próprio. Por Anúncio deixa todos os criativos dentro do mesmo conjunto." label="Distribuição dos Criativos" /></span>
              <span className="rounded-full bg-destructive px-2 text-[10px] font-medium text-white">{n} Criativos</span>
            </div>
            <div role="radiogroup" aria-label="Distribuição dos Criativos" className="grid gap-2 sm:grid-cols-3">
              {DIST.filter(([v]) => !(ex && v === "CAMPAIGN")).map(([v, Icon, t]) => {
                const on = level === v || (isGroups && v === "AD");
                return (
                  <button key={v} type="button" role="radio" aria-checked={on} aria-disabled={isGroups || undefined} tabIndex={isGroups ? -1 : undefined} onClick={() => !isGroups && set({ creativeLevel: v as Draft["creativeLevel"] })} className={cn("flex items-start gap-2 rounded-[10px] border p-3 text-left transition-colors", isGroups ? "pointer-events-none cursor-not-allowed" : "hover:border-primary/50", on ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border", isGroups && !on && "bg-muted/30 opacity-60")}>
                    <RadioDot on={on} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-medium">{isGroups && <Lock className="size-3.5 shrink-0 text-muted-foreground" />}<Icon className="size-3.5 text-primary" />{t}</span>
                      <span className="block text-[11px] text-muted-foreground">{levelCount[v]}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {isGroups && <span className="sr-only">Com este recurso ligado, a distribuição de criativos fica travada em Por Anúncio.</span>}
            <p className="flex items-center gap-2 rounded-[8px] border border-success/20 bg-success/10 p-2 text-xs text-success"><IconInfoCircle className="size-3.5 shrink-0" />{levelDetail[isGroups ? "AD" : level]}</p>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-border p-3">
          <span className="flex items-center gap-1.5 text-xs font-medium"><IconLayoutGrid className="size-4 text-primary" />Mídias diferentes por conjunto<InfoTip text={MEDIA_INFO} label="Mídias diferentes por conjunto" /></span>
          <Switch on={isGroups} onChange={toggleMediaSplit} label="Mídias diferentes por conjunto" />
        </div>
        <div className={cn("grid gap-3", isGroups && auto ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
          {/* with an existing campaign the field is locked at 1 (the ad sets go into it) */}
          <CountInput label={n <= 1 || level === "CAMPAIGN" ? "Campanhas/Criativo" : "Campanhas"} disabled={!!ex} v={ex ? 1 : level === "CAMPAIGN" ? cfg.campaignsPerCreative : cfg.campaignCount} on={(v) => set(level === "CAMPAIGN" ? { campaignsPerCreative: v } : { campaignCount: v })} hint={`= ${ex ? 1 : level === "CAMPAIGN" ? cpc * n : cc} camp.`} />
          <CountInput label="Conjuntos/Campanha" v={cfg.adSetsPerCampaign} on={(v) => set({ adSetsPerCampaign: v })} suggested={level === "ADSET" && n >= 2} hint={adSetHint} />
          <CountInput label="Anúncios/Conjunto" v={cfg.adsPerCreative} on={(v) => set({ adsPerCreative: v })} suggested={level === "AD" && n >= 2} hint={hintAds} />
          {isGroups && auto && <CountInput label="Mídias/Conjunto" purple info="Quantas mídias distintas cada conjunto recebe. O número de conjuntos é calculado automaticamente a partir deste valor e da quantidade de mídias selecionadas." v={k} on={changeK} max={Math.max(1, n)} />}
        </div>
        {adsPerCampaign > MAX_ADS_PER_CAMPAIGN && <p role="alert" className="flex items-center gap-2 rounded-[8px] border border-destructive bg-destructive/20 p-2 text-xs"><CircleAlert className="size-3.5 shrink-0 text-destructive" /><span className="text-destructive">{adsPerCampaign.toLocaleString("pt-BR")} anúncios por campanha • Excede limite de {MAX_ADS_PER_CAMPAIGN}</span></p>}
        {summary && summary.ads > MAX_ADS_PER_JOB && <p role="alert" className="text-xs text-destructive">Este lote teria {summary.ads} anúncios; o limite por envio é {MAX_ADS_PER_JOB}.</p>}
        {isGroups && !n && <p className="text-xs text-muted-foreground">Selecione criativos no passo 1 para distribuir entre os conjuntos.</p>}
        {isGroups && !!n && (
          <>
            <div className="space-y-2">
              <span className="block text-xs font-medium">Como dividir as mídias</span>
              <div role="radiogroup" aria-label="Como dividir as mídias" className="grid gap-2 sm:grid-cols-2">
                {([["auto", "Divisão automática", "Blocos do mesmo tamanho, na ordem da seleção."], ["manual", "Montar os grupos", "Você escolhe quais mídias vão em cada conjunto, e cada grupo pode ter um tamanho diferente."]] as const).map(([v, t, d]) => (
                  <button key={v} type="button" role="radio" aria-checked={splitMode === v} onClick={() => { setSplitMode(v); if (v === "auto") changeK(k ?? 1); }} className="flex cursor-pointer items-start gap-2 rounded-[8px] border border-border p-2 text-left">
                    <RadioDot on={splitMode === v} />
                    <span><span className="block text-xs font-medium">{t}</span><span className="mt-0.5 block text-[10px] text-muted-foreground">{d}</span></span>
                  </button>
                ))}
              </div>
            </div>
            {!auto && <GroupsEditor sel={sel} groupOf={ui.groupOf} setUI={setUI} set={set} media={lk.media} apc={apc} />}
            <div className="space-y-3 rounded-[10px] border border-border bg-card/50 p-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">Prévia da distribuição por conjunto</p>
                <p className="text-xs text-muted-foreground">{auto ? `${pl(n, "mídia", "mídias")} em blocos de até ${k ?? 0}` : pl(G, "grupo", "grupos")}, formando {pl(blocks.length, "conjunto", "conjuntos")} com {pl(previewAds, "anúncio", "anúncios")} no total.</p>
                <p className="font-mono text-xs text-muted-foreground">{adSetHint}</p>
              </div>
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-[8px] border border-border p-2">
                {blocks.slice(0, MAX_PREVIEW).map((gi, i) => (
                  <li key={i} className="break-words px-1.5 py-1 text-xs">Conjunto {i + 1}{!auto && ` (grupo ${nums[gi]})`}: {pl(gs[gi].length * apc, "anúncio", "anúncios")}{auto ? `, ${gs[gi].length === 1 ? "mídia" : "mídias"} ${gs[gi].map((id) => sel.indexOf(id) + 1).join(", ")}` : ` com ${gs[gi].map(mediaName).join(", ")}`}</li>
                ))}
                {blocks.length > MAX_PREVIEW && <li className="px-1.5 py-1 text-xs text-muted-foreground">+ {blocks.length - MAX_PREVIEW} conjuntos</li>}
              </ul>
            </div>
          </>
        )}
      </Section>

      {/* with an existing campaign the type is its own and, if CBO, the amount too (fields locked) */}
      <Section title="Orçamento">
        {/* label on its own row and, 6px below, amount + Daily/Lifetime side by side, like the reference */}
        <div className="space-y-1.5">
          {/* like the reference, the label isn't a <label>: clicking it doesn't focus the field (the name goes in aria-label) */}
          <span className="block select-none text-xs font-medium">{budgetLabel}</span>
          <div className="flex gap-2">
            <AmountInput label={budgetLabel} className={cn(field, mode === "CBO" ? "w-40" : "w-[293px]", "py-1")} disabled={ex?.budgetMode === "CBO"} value={ex?.budgetMode === "CBO" ? undefined : budget.amount} onChange={(v) => set({ budget: { ...budget, amount: v as number } })} />
            <Select aria-label="Tipo de orçamento" disabled={!!ex} className={cn(field, mode === "CBO" ? "w-[110px]" : "w-[100px]", "py-2")} value={ex ? (ex.lifetime ? "lifetime" : "daily") : budget.type} onChange={(e) => { const type = e.target.value as "daily" | "lifetime"; set({ budget: { ...budget, type }, ...(type === "lifetime" && !cfg.schedule?.end ? { schedule: withEnd(cfg.schedule) } : type === "daily" && cfg.schedule?.hours ? { schedule: { ...cfg.schedule, hours: undefined } } : {}) }); }}>
              <option value="daily">Diário</option><option value="lifetime">Vitalício</option>
            </Select>
          </div>
          {mode === "CBO" && <SpendLimitsBox values={budget} daily={daily} usd={usd} onChange={(p) => set({ budget: { ...budget, ...p } })} />}
        </div>
        {converts && <p className="text-xs text-muted-foreground">Convertido para a moeda de cada conta ao enviar.</p>}
        {!lk.memberCurrency && currencies.length > 1 && <p className="text-xs text-warning">Há contas em moedas diferentes ({currencies.join(", ")}): o mesmo número vale em cada moeda (ex.: 50 = R$ 50 e US$ 50), sem conversão.</p>}
      </Section>

      <Section title="Nome do Conjunto" info="Se vazio: [nome_criativo]_CJ01, CJ02...">
        <div className="flex flex-wrap items-center gap-2">
          <NameField id="nome-conjunto" label="Editor de template" placeholder="Digite aqui" value={naming.adset} onChange={(v) => set({ naming: { ...naming, adset: v } })} />
          <GenerateButton onClick={() => setNamer((x) => ({ id: x.id + 1, open: true }))}><IconWand /> Gerar</GenerateButton>
        </div>
        <NamingModal key={namer.id} open={namer.open} level="adset" cfg={cfg} lk={lk} onClose={() => setNamer((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
      </Section>

      <Section title="Pixel de Conversão" icon={IconChartBar} iconClassName="size-4 text-foreground"
        right={<Button type="button" size="sm" variant="outline" className="gap-1.5 text-xs" disabled={pixBusy || !accounts.length} onClick={() => void syncPixels()}><IconRefresh className={pixBusy ? "animate-spin" : ""} /> Sincronizar</Button>}>
        {pixMsg && <p role="status" className="text-xs text-muted-foreground">{pixMsg}</p>}
        {isSales && (
          <div className="space-y-3">
            <span className="flex items-center gap-2 text-sm font-medium"><IconTarget className="size-4 text-primary" />Meta de Performance<InfoTip text="Maximizar Conversões: Otimiza para o maior número de conversões Maximizar Valor das Conversões: Otimiza para o maior valor total de conversão, não apenas o número" label="Meta de Performance" /></span>
            <div role="radiogroup" aria-label="Meta de Performance" className="space-y-2">
              <GoalCard on={!isValue} disabled={roas} hint={roas ? "Indisponível com ROAS mínimo." : undefined} onClick={() => set({ performanceGoal: "CONVERSIONS" })} icon={IconTarget} title="Maximizar Conversões" badge="Recomendado" />
              {isSales && <GoalCard on={isValue} disabled={isCapped || !!cfg.catalog} hint={cfg.catalog ? "Indisponível no catálogo." : isCapped ? "Indisponível com custo-alvo ou lance máximo; mude a estratégia no passo Campanha." : undefined} onClick={() => set({ performanceGoal: "VALUE" })} icon={IconCoin} title="Maximizar Valor das Conversões" sub={isValue ? "Requer um pixel com evento de compra que envie valor" : undefined} />}
            </div>
            {/* no eligibility check here: with a pixel chosen the reference's "inconclusive" notice stays */}
            {isValue && (
              <div className="flex items-start gap-2 rounded-[8px] bg-muted/50 p-2 text-xs">
                {configuredCount ? <IconAlertTriangle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /> : <IconInfoCircle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />}
                <p className="text-muted-foreground">{configuredCount ? "Não foi possível confirmar a elegibilidade do pixel. Verifique se ele tem evento de compra enviando valor." : "Selecione um pixel com evento de compra que envie valor para otimizar por valor."}</p>
              </div>
            )}
          </div>
        )}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex min-w-0 items-center gap-1 text-xs font-medium">Pixel por Conta<InfoTip text="💡 Ao selecionar um pixel, ele será auto-selecionado nas outras contas" label="Pixel por Conta" /></span>
            <span className="text-[10px] tabular-nums text-muted-foreground">{configuredCount}/{accounts.length} configurados</span>
          </div>
          {accounts.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta selecionada.</p>}
          {/* mb-2: in the reference an sr-only comes after the list, which gets the space-y-2 margin (lost in the 12 gap when the event comes below) */}
          <ul className={cn("mb-2 space-y-2", accounts.length > 2 && "max-h-[240px] overflow-y-auto")}>
            {accounts.map((a) => {
              const info = lk.accounts.find((x) => x.id === a.adAccountId);
              const name = info?.name ?? a.adAccountId;
              const readTime = readTimeOf(a.adAccountId, info);
              const items = [...(pixelRequired ? [] : [{ value: "", label: "Sem pixel" }]), ...pixelsOf(a.adAccountId).map((p) => ({ value: p.fbPixelId, label: p.name, sub: p.fbPixelId }))];
              return (
                <li key={a.adAccountId} role="group" aria-label={`${name}: Pixel do Facebook`} className={cn("flex flex-col gap-2 overflow-hidden rounded-[8px] border px-3 py-2 transition-colors", a.pixelId ? "border-purple-500/30 bg-purple-500/5" : "border-border bg-muted/20")}>
                  <div className="min-w-0">
                    <span className="block break-words text-sm font-medium" title={name}>{name}</span>
                    <span className="block font-mono text-[10px] text-muted-foreground">ID {info?.fbId?.replace(/^act_/, "") ?? "—"}</span>
                    {Number.isFinite(readTime) && <span className="mt-1 flex min-w-0 items-center gap-2"><span className="flex min-w-0 items-center gap-1 text-[10px] leading-tight text-success"><IconCircleCheck className="size-3.5 shrink-0" /><span className="min-w-0 break-words">Atualizado {relativeLabel(readTime, now)}</span></span></span>}
                  </div>
                  <SearchList label="Selecione um pixel" value={a.pixelId ?? ""} onChange={(v) => pickPixel(a.adAccountId, v)} placeholder={pixelRequired ? "Selecione (obrigatório)" : "Sem pixel"} searchPlaceholder="Pesquisar por nome ou ID..." icon={IconChartBar} iconClass="text-purple-600" checkClass="ml-2 size-3.5 text-purple-500" emptyText="Nenhum pixel disponível" groups={[{ items }]} />
                  {accounts.length === 1 && a.pixelId && pixelRequired && <div className="-mx-3 -mb-2 mt-0.5 border-t border-purple-500/15 bg-background/60">{eventPicker("px-3 py-2.5")}</div>}
                </li>
              );
            })}
          </ul>
        </div>
        {accounts.length > 1 && configuredCount > 0 && eventPicker()}
      </Section>

      {pixelRequired && (
        <Section title={<span className="flex items-center">Configurações de Atribuição<InfoTip text="A janela de atribuição define o período em que conversões são atribuídas aos anúncios." label="Configurações de Atribuição" /></span>} icon={IconChartBar} iconClassName="size-4 text-foreground"
          right={<Badge>Maximizar Conversões</Badge>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <WindowSelect icon={IconClick} label="Click-through" value={att.click} opts={[[1, "1 dia"], [7, "7 dias"]]} on={(v) => setAtt({ click: v })} />
            <WindowSelect icon={IconEye} label="View-through" value={att.view} opts={[[1, "1 dia"], [0, "Nenhum"]]} on={(v) => setAtt({ view: v })} />
            <WindowSelect icon={IconPlayerPlay} label="Engaged-view" disabled={!hasVideo} value={att.engagedView} opts={[[0, "Nenhum"], [1, "1 dia"]]} on={(v) => setAtt({ engagedView: v })} />
          </div>
        </Section>
      )}

      <Schedule cfg={cfg} set={set} accountTz={lk.accounts.find((x) => x.id === first)?.timezone} memberTimezone={lk.memberTimezone} />
      <AudienceSections {...props} />
    </div>
  );
}

// count as text, without arrows: digits only; on blur it's clamped between 1 and the maximum (250), silently, like the reference
function CountInput({ label, v, on, hint, suggested, info, purple, disabled, max = MAX_COUNT }: { label: string; v?: number; on: (v?: number) => void; hint?: string; suggested?: boolean; info?: string; purple?: boolean; disabled?: boolean; max?: number }) {
  return (
    <div>
      <Lbl>
        <span className={cn("inline-flex items-center gap-1", purple && "text-purple-400")}>
          {/* zero-width space after the slash: the label wraps in a narrow column, like the reference */}
          {label.replace("/", "/\u200b")}{info && <InfoTip text={info} label={label} />}
          {suggested && <span className="rounded-full border border-border bg-background px-1 text-[9px] font-medium text-foreground">Sugerido: 1</span>}
        </span>
      </Lbl>
      {/* like the reference, text with any non-digit character (including pasting "1e5") is rejected entirely */}
      <input type="text" inputMode="numeric" aria-label={label} disabled={disabled} className={cn(field, "w-full py-1", purple && "border-purple-500/40 bg-purple-500/10")} value={v ?? ""}
        onChange={(e) => { const d = e.target.value; if (/\D/.test(d)) return; on(d ? Number(d) : undefined); }}
        onBlur={() => { const c = Math.min(max, Math.max(1, v || 1)); if (c !== v) on(c); }} />
      {hint && <span className="mt-1 block text-[10px] text-muted-foreground">{hint}</span>}
    </div>
  );
}

// amount as text: digits and comma/dot ("12,5" becomes 12.5), no symbol or thousands separator; below 1, like the reference,
// the text stays as typed (with comma) and counts as empty until leaving the field, when it becomes 1
function AmountInput({ value, onChange, className, disabled, id, label, placeholder = "Mín: 1" }: { value?: number; onChange: (v?: number) => void; className?: string; disabled?: boolean; id?: string; label?: string; placeholder?: string }) {
  const [txt, setTxt] = useState(value ? String(value) : "");
  const parse = (t: string) => { const n = Number(t.replace(",", ".")); return n >= 1 ? n : 0; };
  const shown = parse(txt) === (value ?? 0) ? txt : String(value ?? ""); // a value changed from outside (preset, draft) wins over the text
  const change = (raw: string) => {
    const [a, ...b] = raw.replace(/,/g, ".").replace(/[^0-9.]/g, "").split(".");
    const t = b.length ? `${a}.${b.join("")}` : a;
    if (Number(t) >= 1) { setTxt(t); onChange(Number(t)); } else { setTxt(raw.replace(/[^0-9.,]/g, "")); onChange(undefined); }
  };
  const onLeave = () => { if (parseFloat(shown.replace(",", ".")) < 1 || (value !== undefined && value < 1)) { setTxt("1"); onChange(1); } };
  return <input id={id} aria-label={label} type="text" inputMode="decimal" placeholder={placeholder} disabled={disabled} className={className} value={shown} onChange={(e) => change(e.target.value)} onBlur={onLeave} />;
}

const OptionalBadge = () => <span className="inline-flex w-fit shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium">Opcional</span>;

// the reference's "Limites de gastos do conjunto": collapsed initially; switching off clears the values, collapsing keeps them
function SpendLimitsBox({ values, daily, usd, onChange }: { values: SpendLimits; daily: boolean; usd: boolean; onChange: (p: SpendLimits) => void }) {
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(values.adsetSpendMin !== undefined || values.adsetSpendMax !== undefined);
  const perDay = daily ? "/dia" : " por dia da campanha";
  const labelClass = "min-w-0 text-sm font-medium leading-none";
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-4 flex min-h-6 w-full min-w-0 items-center gap-2 text-left text-sm text-muted-foreground hover:text-foreground">
        <IconChevronDown className={cn("size-4 shrink-0 transition-transform duration-150", open && "rotate-180")} />
        <span className="min-w-0 break-words">Limites de gastos do conjunto</span>
      </button>
      {open && (
        <div className="mt-3 space-y-3 border-l-2 border-border pl-4">
          <label className="flex w-fit cursor-pointer items-center gap-2">
            <span className="text-sm font-medium leading-none">Ativar limites de gasto</span>
            <Switch on={enabled} onChange={(v) => { setEnabled(v); if (!v) onChange({ adsetSpendMin: undefined, adsetSpendMax: undefined }); }} label="Ativar limites de gasto" />
          </label>
          {/* like the reference, the grid stays hidden in the DOM: the switch row keeps the space-y-3's 12px below */}
          <div className={cn("grid items-start gap-3 sm:grid-cols-2", !enabled && "hidden")}>
            <div>
              <div className="flex flex-wrap items-center gap-2"><label htmlFor="limite-maximo" className={labelClass}>{daily ? "Máximo diário" : "Máximo total"}</label><OptionalBadge /></div>
              <AmountInput id="limite-maximo" className={cn(field, "mt-1 w-full py-1")} placeholder={usd ? "Ex: $1.00" : ""} value={values.adsetSpendMax} onChange={(v) => onChange({ adsetSpendMax: v })} />
              {/* no dollar exchange rate here: outside dollars only the approximate equivalent */}
              <span className="mt-1 block text-xs text-muted-foreground">{usd ? `Mínimo: $1,00${perDay}` : `Mínimo: ≈ $1 USD${perDay}`}</span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2"><label htmlFor="limite-minimo" className={labelClass}>{daily ? "Mínimo diário" : "Mínimo total"}</label><InfoTip text="Sem máximo definido, qualquer valor positivo é aceito." label={daily ? "Mínimo diário" : "Mínimo total"} /><OptionalBadge /></div>
              <AmountInput id="limite-minimo" className={cn(field, "mt-1 w-full py-1")} placeholder="" value={values.adsetSpendMin} onChange={(v) => onChange({ adsetSpendMin: v })} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// Performance Goal card: solid blue marker with ✓, icon, green badge and requirement text
function GoalCard({ on, onClick, disabled, hint, icon: Icon, title, badge, sub }: { on: boolean; onClick: () => void; disabled?: boolean; hint?: string; icon: React.ComponentType<{ className?: string }>; title: string; badge?: string; sub?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} title={hint} onClick={onClick} className={cn("flex w-full items-start gap-3 rounded-[10px] border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50", on ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
      <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border", on ? "border-primary bg-primary text-white" : "border-muted-foreground/40")}>{on && <IconCheck className="size-2.5" />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-medium"><Icon className="size-4 shrink-0 text-primary" />{title}{badge && <span className="inline-flex items-center rounded-full border border-transparent bg-success/10 px-2 text-[9px] leading-[1.5] font-medium text-success">{badge}</span>}</span>
        {sub && <span className="mt-1 block text-[10px] text-muted-foreground">{sub}</span>}
      </span>
    </button>
  );
}

function WindowSelect({ icon: Icon, label, value, opts, on, disabled }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number; opts: [number, string][]; on: (v: number) => void; disabled?: boolean }) {
  return (
    // flex + gap (not space-y): the Select's hidden input after the trigger would get a margin
    <Box className="flex flex-col gap-2 border-border bg-card">
      <span className="flex items-center gap-2 text-xs font-medium"><Icon className="size-4 text-primary" />{label}</span>
      <Select aria-label={label} disabled={disabled} className={`${field} w-full`} value={value} onChange={(e) => on(Number(e.target.value))}>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </Box>
  );
}

// "Montar os grupos": each group becomes an ad set; in "Ordem da seleção" items can move up/down (the order applies to the names)
function GroupsEditor({ sel, groupOf, setUI, set, media, apc }: { sel: string[]; groupOf: Record<string, number>; setUI: StepProps["setUI"]; set: StepProps["set"]; media: StepProps["lk"]["media"]; apc: number }) {
  const byId = new Map(media.map((m) => [m.id, m]));
  const g = (id: string) => groupOf[id] ?? 1;
  const [groupCount, setGroupCount] = useState(() => Math.max(1, ...sel.map((id) => groupOf[id] ?? 1)));
  const [byName, setByName] = useState(true);
  const total = Math.max(groupCount, ...sel.map(g));
  const nameOf = (id: string) => byId.get(id)?.name ?? id;
  const rows = byName ? [...sel].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "pt-BR", { numeric: true })) : sel;
  const move = (i: number, d: number) => { const next = [...sel]; [next[i], next[i + d]] = [next[i + d], next[i]]; set({ creatives: next }); };
  // removes group r: its media go to group 1 and the groups after it shift down by one
  const removeGroup = (r: number) => { setUI({ groupOf: Object.fromEntries(sel.map((id) => [id, g(id) === r ? 1 : g(id) > r ? g(id) - 1 : g(id)])) }); setGroupCount(total - 1); };
  return (
    <div className="space-y-3 rounded-[10px] border border-border bg-card/50 p-3">
      <div className="space-y-1">
        <p className="text-sm font-medium">Grupos de mídias</p>
        <p className="text-xs text-muted-foreground">Cada grupo vira um conjunto. Escolha o grupo de cada mídia no seletor ao lado dela.</p>
      </div>
      <Button type="button" variant="outline" className="h-8 px-2.5 text-sm" onClick={() => setGroupCount(total + 1)}><Plus />Adicionar grupo</Button>
      <ul className="flex flex-wrap gap-1.5">
        {Array.from({ length: total }, (_, i) => i + 1).map((gn) => {
          const c = sel.filter((id) => g(id) === gn).length;
          return (
            <li key={gn} className="flex items-center gap-1 rounded-[8px] border border-border px-2 py-1 text-xs">
              Grupo {gn}: {pl(c, "mídia", "mídias")}, {pl(c * apc, "anúncio", "anúncios")} no conjunto
              <button type="button" aria-label={`Remover grupo ${gn}`} disabled={total === 1} onClick={() => removeGroup(gn)} className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-destructive disabled:pointer-events-none disabled:opacity-40"><Trash2 className="size-3.5" /></button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">Ordenar a lista:</span>
        {([[true, "Nome, em ordem crescente"], [false, "Ordem da seleção"]] as const).map(([v, t]) => (
          <button key={t} type="button" aria-pressed={byName === v} onClick={() => setByName(v)} className={cn("h-8 rounded-[8px] px-2.5 font-medium transition-colors", byName === v ? "bg-destructive text-white" : "bg-transparent hover:bg-accent")}>{t}</button>
        ))}
      </div>
      <ul className="space-y-1.5">
        {rows.map((id) => {
          const m = byId.get(id);
          const i = sel.indexOf(id);
          return (
            <li key={id} className="flex items-center gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-muted text-muted-foreground">{m?.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt="" className="size-full object-cover" /> : m?.kind === "video" ? <Film className="size-4" /> : <ImageIcon className="size-4" />}</span>
              <span className="min-w-0 flex-1 truncate text-xs">{nameOf(id)}</span>
              {!byName && (
                <>
                  <Button type="button" size="icon-xs" variant="outline" aria-label={`Subir ${nameOf(id)}`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                  <Button type="button" size="icon-xs" variant="outline" aria-label={`Descer ${nameOf(id)}`} disabled={i === sel.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                </>
              )}
              <Select aria-label={`Grupo de ${nameOf(id)}`} className={`${field} w-36 text-xs`} value={g(id)} onChange={(e) => setUI({ groupOf: { ...groupOf, [id]: Number(e.target.value) } })}>
                {Array.from({ length: total }, (_, j) => <option key={j} value={j + 1}>Grupo {j + 1}</option>)}
              </Select>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
