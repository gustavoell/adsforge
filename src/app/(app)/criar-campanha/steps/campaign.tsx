"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, ChevronsUpDown, Dices, Globe, Layers, Lock, TextCursorInput, X } from "lucide-react";
import { IconBriefcase, IconCheck, IconChevronDown, IconChevronRight, IconClick, IconCreditCard, IconDeviceMobile, IconEye, IconFolder, IconHeart, IconHome, IconLayoutGrid, IconPackage, IconPlayerPause, IconPlayerPlay, IconRefresh, IconShoppingCart, IconSpeakerphone, IconUsers, IconWand } from "@/components/icons/tabler";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_NAME_BYTES, renderName } from "@/lib/naming";
import { bidOptions, coerceBid, currencySymbol } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import { listAccountCatalogs, listAccountProductSets, listExistingCampaigns, syncAccounts, type ExistingCampaign } from "../actions";
import { SearchList } from "./search-list";
import type { Draft, StepProps } from "../types";
import { AccountPicker, SearchInput, CheckBox, popupBox, trigger, pill } from "./account-picker";
import { Tip } from "@/components/tip";
import { NamingModal, previewVars, type Level } from "./naming";
import { COUNTRIES } from "./countries";
import { Eyebrow, GenerateButton, InfoTip, NameField, num, Switch, useHighlight } from "./ui";

// the Name editor lives in ui.tsx (the Ad Name uses the same one); the Ad Sets step still imports it from here

// the reference dialog's order
const OBJECTIVES = [
  ["OUTCOME_AWARENESS", "Reconhecimento", IconEye],
  ["OUTCOME_TRAFFIC", "Tráfego", IconClick],
  ["OUTCOME_ENGAGEMENT", "Engajamento", IconHeart],
  ["OUTCOME_LEADS", "Leads", IconUsers],
  ["OUTCOME_APP_PROMOTION", "Promoção de App", IconDeviceMobile],
  ["OUTCOME_SALES", "Vendas", IconShoppingCart],
] as const;
// Engagement goals (destination ON_POST / ON_VIDEO in expand)
const ENGAGEMENT_GOALS: [NonNullable<Draft["engagementGoal"]>, string, string][] = [
  ["POST_ENGAGEMENT", "Engajamento com o anúncio", "Curtidas, comentários e compartilhamentos da publicação do anúncio."],
  ["THRUPLAY", "Reproduções do vídeo (ThruPlay)", "Pessoas que assistem o vídeo até o fim ou por pelo menos 15 segundos. Só com criativos de vídeo."],
];
const EMPTY_CATALOG = { id: "", name: "", productSetId: "", productSetName: "" };
type Obj = NonNullable<(typeof OBJECTIVES)[number][0]>;
type Bid = ReturnType<typeof bidOptions>[number];
type Cat = NonNullable<Draft["specialAdCategories"]>[number];
const CATEGORIES: [Cat, string, React.ComponentType<{ className?: string }>, string][] = [
  ["FINANCIAL_PRODUCTS_SERVICES", "Produtos e serviços financeiros", IconCreditCard, "Anúncios de cartões de crédito, financiamentos de longo prazo, contas correntes e poupança, serviços de investimento, seguros ou outras oportunidades financeiras relacionadas."],
  ["EMPLOYMENT", "Emprego", IconBriefcase, "Anúncios de vagas de emprego, estágios, programas de certificação profissional ou outras oportunidades relacionadas."],
  ["HOUSING", "Moradia", IconHome, "Anúncios de imóveis, seguro residencial, financiamento imobiliário ou outras oportunidades relacionadas."],
  ["ISSUES_ELECTIONS_POLITICS", "Questões sociais, eleições ou política", IconSpeakerphone, "Anúncios sobre questões sociais (como a economia, ou direitos civis e sociais), eleições, ou figuras ou campanhas políticas."],
];
// not in the reference's list, but old drafts may have it: only shows when already declared, so it can be removed
const LEGACY_CATEGORIES: typeof CATEGORIES = [["ONLINE_GAMBLING_AND_GAMING", "Jogos de azar online", Dices, "Anúncios de apostas, cassinos, pôquer, loterias ou outros jogos com dinheiro real."]];
// the reference's labels, in grid order
const BID_UI: Record<Bid, string> = { LOWEST_COST_WITHOUT_CAP: "Volume mais alto", COST_CAP: "Meta de custo por resultado", LOWEST_COST_WITH_BID_CAP: "Limite de lance (bid cap)", LOWEST_COST_WITH_MIN_ROAS: "Meta de ROAS" };
const BIDS = Object.keys(BID_UI) as Bid[];
// badge row (Requer criativos) 6px below the card title
const badgeRow = "mt-1.5 flex flex-wrap items-center gap-1";
// 12/400 description below the card title
const desc = "mt-0.5 block text-xs font-normal text-muted-foreground";
// 34px trigger for the special category and the country (focus and transition live in each one)
const selectTrigger = "flex h-[34px] min-w-0 items-center justify-between gap-2 rounded-[8px] border border-input bg-transparent px-3 py-2 text-left text-xs shadow-sm outline-none hover:bg-accent/40 disabled:cursor-not-allowed disabled:opacity-60";
const EXISTING_TEXT = "Em vez de criar uma campanha nova, anexa os novos conjuntos e anúncios a uma campanha que já existe no Facebook (preserva o aprendizado).";

// the reference's radio card: 16px dot (with shadow and focus ring), optional blue icon and 14/500 title; locked (existing campaign or no creative) = padlock instead of the icon, 60% opacity and dimmed background
// `tab`: enters the Tab order even when unchecked (a group that starts with nothing checked)
function OptCard({ on, onClick, icon: Icon, title, disabled, locked, tall, tab, children }: { on: boolean; onClick: () => void; icon?: React.ComponentType<{ className?: string }>; title: React.ReactNode; disabled?: boolean; locked?: boolean; tall?: boolean; tab?: boolean; children?: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} tabIndex={on || tab ? 0 : -1} disabled={disabled} onClick={onClick} className={cn("group flex w-full cursor-pointer gap-2 rounded-[10px] border p-3 text-left text-[14px] font-medium outline-none transition-colors duration-150 disabled:cursor-not-allowed", locked ? "disabled:bg-muted/30 disabled:opacity-60" : "disabled:opacity-50", tall ? "items-start" : "min-h-[46px] items-center", on ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border enabled:hover:border-primary/50")}>
      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30 shadow-xs group-focus-visible:border-ring group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50", tall && "mt-0.5")}>{on && <svg aria-hidden viewBox="0 0 24 24" className="size-2 fill-primary text-primary"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth={2} /></svg>}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-1.5">
          {locked ? <Lock className="mt-[3px] size-3.5 shrink-0 text-muted-foreground" /> : Icon && <Icon className="mt-[3px] size-3.5 shrink-0 text-primary" />}
          <span className="leading-5">{title}</span>
        </span>
        {children}
      </span>
    </button>
  );
}
// the reference's radiogroup: only the checked option is in the Tab order and the arrows switch the option
function arrowKeys(e: React.KeyboardEvent<HTMLElement>) {
  const d = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
  const opts = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]:not(:disabled)")];
  const i = opts.indexOf(e.target as HTMLElement);
  if (!d || i < 0) return;
  e.preventDefault();
  const o = opts[(i + d + opts.length) % opts.length];
  o.focus();
  o.click();
}
const bytes = (s: string) => new TextEncoder().encode(s).length;
// horizontal arrows (tabler chart-arrows) for the Bid Strategy: lucide doesn't have this icon
const ChartArrows = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M3 18l14 0" /><path d="M9 9l3 3l-3 3" /><path d="M14 15l3 3l-3 3" /><path d="M3 3l0 18" /><path d="M3 12l9 0" /><path d="M18 3l3 3l-3 3" /><path d="M3 6l18 0" />
  </svg>
);

export function Campaign({ cfg, set, setUI, ui, lk }: StepProps) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const accounts = cfg.accounts ?? [];
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const accountCurrency = (id: string) => lk.accounts.find((a) => a.id === id)?.currency;
  const sym = currencySymbol(lk.memberCurrency ?? accountCurrency(accounts[0]?.adAccountId)); // Default Currency from Settings, converted on submit
  const converts = !!lk.memberCurrency && accounts.some((a) => { const c = accountCurrency(a.adAccountId); return !!c && c !== lk.memberCurrency; });
  const creativeLevel = cfg.creativeLevel ?? "AD";
  const objective: Obj = cfg.objective ?? "OUTCOME_SALES";
  const catalog = cfg.catalog;
  const onlyVideo = !!cfg.creatives?.length && cfg.creatives.every((id) => lk.media.find((m) => m.id === id)?.kind === "video");
  const bid = coerceBid(objective, cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP");
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  const [namer, setNamer] = useState<{ level: Level; id: number; open: boolean }>({ level: "campaign", id: 0, open: false });
  const openNamer = (level: Level) => setNamer((n) => ({ level, id: n.id + 1, open: true }));
  const ex = cfg.existingCampaign;
  const exOn = !!ex || !!ui.existingOn;
  const mode = ex?.budgetMode ?? budget.mode;
  const multi = accounts.length > 1;
  const activate = cfg.activateOnPublish ?? false;
  const cats = cfg.specialAdCategories ?? [];
  const bidLocked = !!ex?.bidStrategy; // existing CBO: the bid comes from the campaign
  const allowed = bidOptions(objective);
  // like the reference: without a creative, CBO and ABO are locked (only Catalog doesn't need creatives)
  const noCreative = !cfg.creatives?.length;
  const requiresCreatives = noCreative && (
    <>
      <span className={desc}>Selecione criativos na etapa anterior</span>
      <span className={badgeRow}><span className="inline-flex h-4 items-center gap-0.5 rounded-full border border-muted-foreground/20 bg-muted px-1.5 text-[9px] font-medium text-muted-foreground"><IconPackage className="size-2.5" />Requer criativos</span></span>
    </>
  );
  const leads = objective === "OUTCOME_LEADS";
  // starts unchecked, like the reference; the choice is kept when switching objective and step
  const leadForm = !!cfg.leadForm;
  const leadSite = !leadForm && ui.leadLocal === "site";
  // special category country: unchecking all keeps the country and rechecking brings it back (like the reference)
  const savedCountry = useRef<string[] | undefined>(undefined);
  const hasVariable = /\{[^}]+\}/.test(naming.campaign);

  // the account's default page/Instagram/pixel (the user adjusts them in the Ad Sets step)
  const mk = (id: string) => {
    const a = lk.accounts.find((x) => x.id === id)!;
    const page = lk.pages.find((p) => p.connectionId === a.connectionId);
    const px = lk.pixels.find((p) => p.adAccountId === id);
    return { adAccountId: id, pageId: page?.fbPageId ?? "", ...(page?.igId ? { instagramIds: [page.igId] } : {}), ...(px ? { pixelId: px.fbPixelId } : {}) };
  };
  // an existing campaign only applies with exactly 1 account: any other selection discards it
  const setAccounts = (list: typeof accounts) => {
    if (list.length !== 1 && exOn) { set({ accounts: list, existingCampaign: undefined }); setUI({ existingOn: false }); }
    else set({ accounts: list, ...(ex ? { existingCampaign: undefined } : {}) }); // switching the account invalidates the chosen campaign
  };
  // a bid the new objective doesn't accept falls back to "Volume mais alto" and its amount is cleared
  const setObjective = (o: Obj) => {
    const nb = coerceBid(o, bid);
    set({ objective: o, bidStrategy: nb, ...(o !== "OUTCOME_SALES" && catalog ? { catalog: undefined } : {}), ...(nb !== bid ? { roasGoal: undefined, ...(bid === "COST_CAP" || bid === "LOWEST_COST_WITH_BID_CAP" ? { bidAmount: undefined } : {}) } : {}) });
  };
  // with an existing campaign the field shows its name (read-only)
  const displayName = ex ? ex.name : renderName(naming.campaign, previewVars(cfg, lk, "campaign", naming.seqStart ?? "1", naming.custom ?? {})).name;

  async function syncAll() {
    setSyncing(true);
    const ids = accounts.length ? accounts.map((a) => a.adAccountId) : lk.accounts.filter((a) => !a.block).map((a) => a.id);
    const r = await syncAccounts(ids);
    setSyncing(false);
    setSyncMsg(r.ok ? { ok: true, text: "Contas sincronizadas." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }
  const toggleExisting = (on: boolean) => {
    setUI({ existingOn: on });
    if (!on) set({ existingCampaign: undefined });
    else if (creativeLevel === "CAMPAIGN") set({ creativeLevel: "AD" });
  };
  // clicking the chosen one again unchecks it
  const pickExisting = (c: ExistingCampaign | null) => {
    if (!c) return set({ existingCampaign: undefined });
    const o = OBJECTIVES.find((x) => x[0] === c.objective)?.[0];
    if (!o) return;
    set({ catalog: undefined, existingCampaign: { id: c.id, name: c.name, budgetMode: c.budgetMode, bidStrategy: c.budgetMode === "CBO" ? c.bidStrategy : undefined, lifetime: c.lifetime }, objective: o, bidStrategy: coerceBid(o, c.budgetMode === "CBO" && c.bidStrategy && bidOptions(o).includes(c.bidStrategy as Bid) ? (c.bidStrategy as Bid) : bid), budget: { ...budget, mode: c.budgetMode } });
  };

  return (
    <>
      <section className="rounded-[14px] border border-border bg-card transition-shadow duration-200">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <h2 className="text-[16px] font-semibold">Configurações da Campanha</h2>
          <ObjectivePicker value={objective} onChange={setObjective} disabled={!!ex} />
        </div>

        <div className="space-y-3 px-4 pb-3.5 pt-2">
          {/* Leads: instant form (chosen per page in the Ads step) or website conversion */}
          {leads && (
            <div className="space-y-1.5 rounded-[8px] border border-border p-3">
              <p id="local-conversao" className="text-xs font-medium">Local de conversão (obrigatório)</p>
              <p className="text-[11px] text-muted-foreground">Onde o lead será capturado. A escolha define o resto da configuração: formulário dentro do Facebook ou pixel e evento no seu site.</p>
              <div role="radiogroup" aria-labelledby="local-conversao" onKeyDown={arrowKeys} className="grid gap-2 pt-1 sm:grid-cols-2">
                {/* tall: both cards get the reference's height */}
                <OptCard tall on={leadForm} tab={!leadSite && !leadForm} onClick={() => set({ leadForm: true })} icon={TextCursorInput} title="Formulário instantâneo"><span className={desc}>O lead preenche um formulário dentro do próprio Facebook, sem sair do anúncio.</span>{leadForm && <span className={desc}>Escolha o formulário de cada página no passo Anúncios.</span>}</OptCard>
                <OptCard tall on={leadSite} tab={!leadSite && !leadForm} onClick={() => { set({ leadForm: undefined }); setUI({ leadLocal: "site" }); }} icon={Globe} title="Conversão no site"><span className={desc}>O anúncio leva ao seu site e a campanha otimiza por um evento do pixel, como Contato ou Lead.</span></OptCard>
              </div>
            </div>
          )}
          {objective === "OUTCOME_ENGAGEMENT" && (
            <div className="space-y-1.5 rounded-[8px] border border-border p-3">
              <p id="meta-engajamento" className="text-xs font-medium">Meta de desempenho</p>
              <div role="radiogroup" aria-labelledby="meta-engajamento" onKeyDown={arrowKeys} className="grid gap-2 pt-1 sm:grid-cols-2">
                {ENGAGEMENT_GOALS.map(([v, t, d]) => {
                  const on = (cfg.engagementGoal ?? "POST_ENGAGEMENT") === v;
                  const blocked = v === "THRUPLAY" && !onlyVideo;
                  return <OptCard key={v} tall on={on} disabled={blocked && !on} onClick={() => set({ engagementGoal: v })} title={t}><span className={desc}>{d}</span></OptCard>;
                })}
              </div>
              {cfg.engagementGoal === "THRUPLAY" && !onlyVideo && <p role="alert" className="text-[11px] text-destructive">ThruPlay só vale com criativos de vídeo; troque a meta ou os criativos.</p>}
            </div>
          )}
          {objective === "OUTCOME_APP_PROMOTION" && (
            <div className="space-y-2 rounded-[8px] border border-border p-3">
              <p className="text-xs font-medium">App promovido (obrigatório)</p>
              <p className="text-[11px] text-muted-foreground">O anúncio leva à loja do app e a campanha otimiza por instalações. O app precisa estar registrado na Meta e liberado para a conta de anúncio.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-medium">ID do app na Meta
                  <input inputMode="numeric" placeholder="123456789012345" value={cfg.app?.applicationId ?? ""} onChange={(e) => set({ app: { applicationId: e.target.value.replace(/\D/g, ""), storeUrl: cfg.app?.storeUrl ?? "" } })} className="block h-8 w-full rounded-[8px] border border-input bg-input/30 px-3 text-sm font-normal shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
                </label>
                <label className="space-y-1 text-xs font-medium">Link da loja (Google Play ou App Store)
                  <input type="url" placeholder="https://play.google.com/store/apps/details?id=..." value={cfg.app?.storeUrl ?? ""} onChange={(e) => set({ app: { applicationId: cfg.app?.applicationId ?? "", storeUrl: e.target.value.trim() } })} className="block h-8 w-full rounded-[8px] border border-input bg-input/30 px-3 text-sm font-normal shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
                </label>
              </div>
            </div>
          )}
          <div className="space-y-3">
            <Eyebrow>Identificação</Eyebrow>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="contas-anuncio" className="text-xs font-medium">Contas de Anúncio *</label>
                <Button type="button" size="sm" variant="outline" className="h-7 w-[102px] gap-1.5 text-xs" title="Sincronizar contas com o Facebook" disabled={syncing} onClick={() => void syncAll()}><IconRefresh className={syncing ? "animate-spin" : ""} /> Sincronizar</Button>
              </div>
              <AccountPicker
                id="contas-anuncio"
                accounts={lk.accounts}
                selected={accounts.map((a) => a.adAccountId)}
                onChange={(ids) => setAccounts(ids.map((id) => accounts.find((a) => a.adAccountId === id) ?? mk(id)))}
              />
            </div>
            {syncMsg && <p role={syncMsg.ok ? "status" : "alert"} className={`text-xs ${syncMsg.ok ? "text-muted-foreground" : "text-destructive"}`}>{syncMsg.text}</p>}

            {accounts.length > 0 && (
              <div className="space-y-3 rounded-[10px] border border-border bg-card/50 p-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex items-center gap-1">
                    {/* clicking the text toggles, like the reference's <label> */}
                    <label className={cn("select-none text-sm font-medium", !multi && "cursor-pointer")} onClick={() => !multi && toggleExisting(!exOn)}>Adicionar a uma campanha existente</label>
                    <InfoTip text={exOn ? `${EXISTING_TEXT} Cada campanha selecionada recebe a estrutura completa de conjuntos e anúncios configurada no wizard. Segmentação, orçamento e demais configurações de nível campanha serão herdadas da campanha existente.` : EXISTING_TEXT} label="Adicionar a uma campanha existente" />
                  </span>
                  {/* existing campaign only with one account (AdsForge rule) */}
                  <Tip text={multi ? "Disponível só com uma conta de anúncio selecionada." : undefined}>
                    <span className="inline-flex"><Switch on={exOn} onChange={toggleExisting} label="Adicionar a uma campanha existente" disabled={multi} /></span>
                  </Tip>
                </div>
                {exOn && accounts.length === 1 && <ExistingPicker key={accounts[0].adAccountId} accountId={accounts[0].adAccountId} chosen={ex} onPick={pickExisting} />}
              </div>
            )}
            {multi && (
              <div role="group" aria-label={`${accounts.length} contas selecionadas`} className="-mt-1.5 rounded-[8px] border border-primary/20 bg-primary/10 p-2">
                <div className="flex items-center gap-1.5"><Layers className="size-3.5 text-primary" /><span className="text-xs font-medium">{accounts.length} contas selecionadas</span><InfoTip text="Campanhas idênticas serão criadas em cada conta." label="Contas selecionadas" /></div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label id="rotulo-nome" className="text-xs font-medium">Nome da Campanha *</label>
              {/* "~" when there are variables: the size is the final name's, which changes per account */}
              <span className={cn("text-[10px] tabular-nums", bytes(displayName) > 350 ? "text-warning" : "text-muted-foreground")}>{hasVariable && !ex ? "~" : ""}{bytes(displayName)}/{MAX_NAME_BYTES}</span>
            </div>
            {/* field that grows over several lines and "Gerar" outside it, on the right */}
            <div className="flex flex-wrap items-center gap-2">
              <NameField value={ex ? ex.name : naming.campaign} readOnly={!!ex} onChange={(v) => set({ naming: { ...naming, campaign: v } })} />
              <GenerateButton onClick={() => openNamer("campaign")} disabled={!!ex}>{ex ? <Lock /> : <IconWand />} Gerar</GenerateButton>
            </div>
          </div>

          <div className="h-px bg-border" />

          <div className="space-y-2">
            {/* the "?" stays outside the title, like the reference: the title's name doesn't carry the tip text */}
            <div className="flex items-center gap-1"><Eyebrow>Tipo de Campanha</Eyebrow><InfoTip text="CBO (Orçamento de Campanha): o Facebook distribui o orçamento entre os conjuntos. ABO (Orçamento por Conjunto): você define o orçamento de cada conjunto. Catálogo: anúncios dinâmicos a partir do seu catálogo de produtos." label="Tipo de Campanha" /></div>
            <div role="radiogroup" aria-label="Tipo de campanha" onKeyDown={arrowKeys} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <OptCard tall on={!catalog && mode === "CBO"} disabled={!!ex || noCreative} locked={!!ex || noCreative} onClick={() => set({ catalog: undefined, budget: { ...budget, mode: "CBO" } })} icon={IconFolder} title="CBO (Orçamento de Campanha)">{requiresCreatives}</OptCard>
              <OptCard tall on={!catalog && mode === "ABO"} disabled={!!ex || noCreative} locked={!!ex || noCreative} onClick={() => set({ catalog: undefined, budget: { ...budget, mode: "ABO" } })} icon={IconLayoutGrid} title="ABO (Orçamento por Conjunto)">{requiresCreatives}</OptCard>
              {/* catalog: Sales with campaign budget; goal "Maximizar conversões" (minimum ROAS requires maximizing value) */}
              <OptCard tall on={!!catalog} disabled={!!ex || objective !== "OUTCOME_SALES"} locked={leads || !!ex} onClick={() => set({ catalog: catalog ?? EMPTY_CATALOG, budget: { ...budget, mode: "CBO" }, performanceGoal: "CONVERSIONS", ...(bid === "LOWEST_COST_WITH_MIN_ROAS" ? { bidStrategy: "LOWEST_COST_WITHOUT_CAP" as const, roasGoal: undefined } : {}) })} icon={IconPackage} title="Catálogo">
                {leads ? <span className={desc}>Catálogo não está disponível em Leads: o anúncio de catálogo é montado a partir dos produtos e não tem onde encaixar o formulário instantâneo. Use Orçamento por campanha (CBO) ou por conjunto (ABO).</span>
                  : <span className={desc}>{objective === "OUTCOME_SALES" ? "Anúncios montados com os produtos de um conjunto do catálogo; dispensa criativos." : "Disponível só no objetivo Vendas."}</span>}
              </OptCard>
            </div>
            {catalog && <CatalogPicker accountId={accounts[0]?.adAccountId} value={catalog} onChange={(c) => set({ catalog: c })} />}
          </div>

          {/* the box and the notes below the grid sit 20px below it (the margin collapses with space-y-2) */}
          <div className="mt-3 space-y-2 border-t border-border pt-3">
            <span className="flex items-center gap-1.5 text-xs font-medium"><ChartArrows className="size-4 text-primary" />Estratégia de Lance<InfoTip text="Define como o Facebook dá lances nos leilões de anúncios. Volume mais alto: máximo de resultados com o orçamento. Meta de custo por resultado: o custo médio por resultado fica próximo do valor informado. Limite de lance (bid cap): lance máximo por leilão. Meta de ROAS: retorno mínimo sobre o investimento, entre 0,001 e 1.000." label="Estratégia de Lance" /></span>
            {/* all 4 always visible; the ones the objective doesn't accept are dimmed */}
            <div role="radiogroup" aria-label="Estratégia de lance" onKeyDown={arrowKeys} className="grid gap-2 sm:grid-cols-2">
              {BIDS.map((v) => <OptCard key={v} on={bid === v} disabled={bidLocked || !allowed.includes(v) || (!!catalog && v === "LOWEST_COST_WITH_MIN_ROAS")} locked={bidLocked} title={BID_UI[v]} onClick={() => set({ bidStrategy: v, ...(v === "LOWEST_COST_WITH_MIN_ROAS" ? { performanceGoal: "VALUE" as const } : v === "COST_CAP" || v === "LOWEST_COST_WITH_BID_CAP" ? { performanceGoal: "CONVERSIONS" as const } : {}) })} />)}
            </div>
            {objective === "OUTCOME_AWARENESS" && <p className="mt-5 text-[11px] text-muted-foreground">Reconhecimento usa apenas Volume mais alto. Meta de custo por resultado, limite de lance (bid cap) e meta de ROAS não se aplicam a este objetivo.</p>}
            {leads && <p className="mt-5 text-[11px] text-muted-foreground">Leads não usa meta de ROAS: ela mede retorno sobre compras, que campanha de captação de contato não gera. Volume mais alto, meta de custo por resultado e limite de lance (bid cap) continuam disponíveis.</p>}
            {(bid === "COST_CAP" || bid === "LOWEST_COST_WITH_BID_CAP") && (
              <div className="mt-5 space-y-1.5 rounded-[10px] border border-border bg-muted/30 p-3">
                <label htmlFor="valor-lance" className="block text-xs font-medium">{BID_UI[bid]}</label>
                <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{sym}</span><Decimal id="valor-lance" placeholder="100.00" value={cfg.bidAmount} onChange={(v) => set({ bidAmount: v })} /></div>
                <p className="text-[10px] text-muted-foreground">{bid === "COST_CAP" ? "Custo médio próximo a este valor" : "Lance máximo por leilão"}</p>
                {converts && <p className="text-xs text-muted-foreground">Convertido para a moeda de cada conta ao enviar.</p>}
              </div>
            )}
            {bid === "LOWEST_COST_WITH_MIN_ROAS" && (
              // flex column: the notice's mt-1 adds to the spacing (doesn't collapse), 105px box like the reference
              <div className="mt-5 flex flex-col space-y-1.5 rounded-[10px] border border-border bg-muted/30 p-3">
                <label htmlFor="valor-roas" className="block text-xs font-medium">Meta de ROAS</label>
                <Decimal id="valor-roas" placeholder="1.00" value={cfg.roasGoal} onChange={(v) => set({ roasGoal: v })} />
                <p className="mt-1 text-[10px] text-warning">Requer pixel com dados de valor de compra (value + currency)</p>
              </div>
            )}
          </div>

          {/* with an existing campaign the category is its own: stays visible, locked */}
          {(
            <div className="mt-3 space-y-2 border-t border-border pt-3">
              <Eyebrow>Categoria especial</Eyebrow>
              <div className="flex items-center gap-1">
                <CategoryPicker disabled={!!ex} value={cats} onChange={(v) => {
                  if (!v.length) { savedCountry.current = cfg.specialAdCategoryCountry; set({ specialAdCategories: [], specialAdCategoryCountry: undefined }); }
                  else set({ specialAdCategories: v, ...(!cats.length && savedCountry.current ? { specialAdCategoryCountry: savedCountry.current } : {}) });
                }} />
                <InfoTip text="Declare se seus anúncios são relacionados a crédito, emprego, moradia, temas sociais, eleições ou política. O Facebook aplica regras de targeting mais rígidas; alguns requisitos variam por país. Se nenhuma das categorias se aplica ao seu anúncio, você não precisa selecionar uma categoria especial." label="Categoria especial" />
              </div>
              {cats.length > 0 && !ex && (
                <div className="space-y-1.5">
                  <span className="flex items-center gap-1 text-xs font-medium">País<InfoTip text="Selecione o país onde a campanha será veiculada. Obrigatório pra categorias especiais: sem ele, o Facebook aceita criar a campanha em PAUSED, mas barra a ativação." label="País" /></span>
                  <CountryPicker value={cfg.specialAdCategoryCountry ?? []} onChange={(v) => set({ specialAdCategoryCountry: v })} />
                </div>
              )}
            </div>
          )}

          <div className="h-px bg-border" />
          <div className={cn("mt-4 flex items-center justify-between gap-3 rounded-[10px] border p-3 transition-colors duration-300", activate ? "border-success/30 bg-success/10" : "border-warning/30 bg-warning/10")}>
            <div className="flex min-w-0 items-center gap-3">
              {/* only the box transitions; circle and text switch instantly */}
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", activate ? "bg-success/20 text-success" : "bg-warning/20 text-warning")}>{activate ? <IconPlayerPlay className="size-4" /> : <IconPlayerPause className="size-4" />}</span>
              <span className={cn("flex items-center gap-1 text-sm font-semibold", activate ? "text-success" : "text-warning")}>
                {activate ? "Publicar ativas" : "Publicar pausadas"}
                <InfoTip text={activate ? "Suas campanhas serão publicadas ativas e começarão a gastar assim que forem aprovadas. Com agendamento, veicularão na data programada." : "Suas campanhas serão publicadas pausadas. Você precisará ativá-las manualmente depois."} label={activate ? "Publicar ativas" : "Publicar pausadas"} />
              </span>
            </div>
            <Switch on={activate} onChange={(v) => set({ activateOnPublish: v })} label="Publicar ativas" />
          </div>
        </div>
      </section>
      <NamingModal key={namer.id} open={namer.open} level={namer.level} cfg={cfg} lk={lk} onClose={() => setNamer((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
    </>
  );
}

// objective in the card's corner: "Vendas ›" opens the "Selecione um objetivo" dialog (no bar or footer, like the reference)
function ObjectivePicker({ value, onChange, disabled }: { value: Obj; onChange: (v: Obj) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false); // the "?" tip opens along with the dialog, like the reference
  const [, label, Cur] = OBJECTIVES.find((o) => o[0] === value)!;
  return (
    <>
      {/* no focus classes, like the reference: Tab shows the browser outline in ring/50 color (globals.css base) */}
      <button type="button" aria-haspopup="dialog" disabled={disabled} onClick={() => { setOpen(true); setTipOpen(true); }} className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-border bg-card px-3 py-1.5 text-[14px] leading-5 transition-all duration-150 hover:border-primary/50 disabled:pointer-events-none disabled:opacity-60">
        <span className="flex size-5 items-center justify-center rounded-full bg-success/10"><Cur className="size-3 text-success" /></span>
        {label}
        <IconChevronRight className="size-4 text-muted-foreground" />
      </button>
      <Dialog.Root open={open} onOpenChange={(o, d) => {
        // with the tip open the 1st Esc closes only the tip, the 2nd closes the dialog
        if (!o && d.reason === "escape-key" && tipOpen) return setTipOpen(false);
        setOpen(o);
        if (!o) setTipOpen(false); // doesn't stay visible while the dialog exits
      }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          {/* like the reference, closing with the mouse, Esc or a pick leaves no ring on the button */}
          <Dialog.Popup tabIndex={-1} className="fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-center gap-1 pr-6">
              <Dialog.Title className="text-lg font-semibold leading-none">Selecione um objetivo</Dialog.Title>
              <InfoTip open={tipOpen} onOpenChange={setTipOpen} label="Selecione um objetivo" text="Vendas: exibe anúncios para quem tem maior probabilidade de comprar. Reconhecimento: exibe seu anúncio para o maior número de pessoas. Tráfego: leva pessoas ao seu site. Engajamento: mais interações com o anúncio ou reproduções do vídeo. Leads: capta cadastros e contatos, por formulário instantâneo ou por eventos do seu pixel no site. Promoção de App: leva pessoas a instalar o seu app." />
            </div>
            <div role="radiogroup" aria-label="Objetivo" className="grid gap-3 py-4">
              {OBJECTIVES.map(([v, l, Icon]) => {
                const on = v === value;
                // Dialog.Close: picking already closes the dialog
                return (
                  <Dialog.Close key={l} role="radio" aria-checked={on} onClick={() => onChange(v)} className={cn("flex cursor-pointer items-center gap-3 rounded-[10px] border p-3 text-left outline-none ring-offset-background transition-colors focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2", on ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border hover:border-primary/50 hover:bg-muted/50")}>
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", on ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground")}><Icon className="size-5" /></span>
                    <span className={cn("flex-1 text-[16px] font-medium", on && "text-primary")}>{l}</span>
                    {on && <IconCheck className="size-5 text-primary" />}
                  </Dialog.Close>
                );
              })}
            </div>
            <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 outline-none ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

// catalog and product set read from Meta via the 1st account's profile (the token stays on the server), in the Ad Sets step's search lists
function CatalogPicker({ accountId, value, onChange }: { accountId?: string; value: NonNullable<Draft["catalog"]>; onChange: (c: NonNullable<Draft["catalog"]>) => void }) {
  const [cats, setCats] = useState<{ id: string; name: string; bm: string }[] | null>(null);
  const [sets, setSets] = useState<{ id: string; name: string; products: number | null }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!accountId) return;
    let alive = true;
    void listAccountCatalogs(accountId).then((r) => { if (!alive) return; if (r.ok) { setCats(r.catalogs); setError(r.notices[0] ?? null); } else setError(r.error); });
    return () => { alive = false; };
  }, [accountId]);
  useEffect(() => {
    if (!accountId || !value.id) return;
    let alive = true;
    void listAccountProductSets(accountId, value.id).then((r) => { if (!alive) return; if (r.ok) setSets(r.sets); else setError(r.error); });
    return () => { alive = false; };
  }, [accountId, value.id]);
  if (!accountId) return <p className="text-xs text-muted-foreground">Selecione uma conta de anúncio para escolher o catálogo.</p>;
  return (
    <div className="space-y-2 rounded-[10px] border border-border bg-card/50 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <span className="block text-xs font-medium">Catálogo *</span>
          <SearchList label="Catálogo" value={value.id} placeholder={cats ? "Selecione o catálogo" : "Carregando catálogos…"} searchPlaceholder="Pesquisar por nome ou ID..." icon={IconPackage} iconClass="text-primary" emptyText="Nenhum catálogo neste perfil"
            groups={[{ items: (cats ?? []).map((c) => ({ value: c.id, label: c.name, sub: `${c.bm} · ${c.id}` })) }]}
            onChange={(id) => { setSets(null); onChange({ id, name: cats?.find((c) => c.id === id)?.name ?? id, productSetId: "", productSetName: "" }); }} />
        </div>
        <div className="space-y-1">
          <span className="block text-xs font-medium">Conjunto de produtos *</span>
          <SearchList label="Conjunto de produtos" value={value.productSetId} placeholder={!value.id ? "Escolha o catálogo antes" : sets ? "Selecione o conjunto" : "Carregando conjuntos…"} searchPlaceholder="Pesquisar por nome ou ID..." icon={IconLayoutGrid} iconClass="text-primary" emptyText="Nenhum conjunto neste catálogo"
            groups={[{ items: (value.id ? sets ?? [] : []).map((s) => ({ value: s.id, label: s.name, sub: s.products === null ? s.id : `${s.products} produtos · ${s.id}` })) }]}
            onChange={(id) => onChange({ ...value, productSetId: id, productSetName: sets?.find((s) => s.id === id)?.name ?? id })} />
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">Os textos do passo Anúncios viram o modelo do anúncio (aceitam {"{{product.name}}"}, {"{{product.price}}"}…); imagem e link vêm de cada produto. Com várias contas, o perfil de cada uma precisa ter acesso a este catálogo.</p>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

// "OUTCOME_TRAFFIC" -> "Traffic", like the reference's badge
const objectiveName = (o: string) => { const s = o.replace(/^OUTCOME_/, "").replace(/_/g, " ").toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };

// the account's campaigns, loaded on the server (the token doesn't leave it): trigger + search list, like the accounts one
function ExistingPicker({ accountId, chosen, onPick }: { accountId: string; chosen?: { id: string; name: string }; onPick: (c: ExistingCampaign | null) => void }) {
  const [list, setList] = useState<ExistingCampaign[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let alive = true;
    void listExistingCampaigns(accountId).then((r) => { if (!alive) return; if (r.ok) setList(r.campaigns); else setErr(r.error); });
    return () => { alive = false; };
  }, [accountId]);
  const status = list?.find((c) => c.id === chosen?.id)?.status;
  const term = q.trim().toLowerCase();
  const shown = (list ?? []).filter((c) => !term || c.name.toLowerCase().includes(term) || c.id.includes(term));
  // only those with a supported objective get the highlight; Enter checks/unchecks and the list stays open
  const eligible = shown.filter((c) => OBJECTIVES.some((o) => o[0] === c.objective));
  const { active, setActive, onKeys, listRef } = useHighlight(eligible.length, (i) => onPick(chosen?.id === eligible[i].id ? null : eligible[i]));
  if (err) return <p role="alert" className="text-xs text-destructive">{err}</p>;
  return (
    <Popover.Root onOpenChange={(o) => { setActive(0); if (!o) setQ(""); }}>
      <Popover.Trigger disabled={!list} aria-label="Campanha existente" className={trigger}>
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {!list ? <span className="text-muted-foreground">Carregando campanhas…</span>
            : chosen ? <><span className={cn("size-1.5 shrink-0 rounded-full", status === "ACTIVE" ? "bg-success" : "bg-warning")} /><span className="truncate">{chosen.name}</span></>
            : <span className="text-muted-foreground">Selecione uma campanha…</span>}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={search} className={cn(popupBox, "w-max min-w-[var(--anchor-width)] max-w-[calc(100vw-2rem)]")}>
            <div onKeyDown={onKeys}><SearchInput ref={search} value={q} onChange={(v) => { setQ(v); setActive(0); }} placeholder="Selecione uma campanha…" /></div>
            <ul ref={listRef} role="listbox" aria-label="Campanhas existentes" className="max-h-[300px] overflow-y-auto">
              {shown.map((c) => {
                const i = eligible.indexOf(c);
                const on = chosen?.id === c.id;
                return (
                  <li key={c.id} role="option" aria-selected={on} aria-disabled={i < 0}>
                    <button type="button" disabled={i < 0} title={i < 0 ? "Objetivo não suportado" : undefined} onMouseMove={() => i >= 0 && setActive(i)} onClick={() => onPick(on ? null : c)} className={cn("flex w-full items-start gap-2 rounded-[6px] px-2 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-50", i >= 0 && i === active && "bg-accent")}>
                      <CheckBox on={on} className="mt-0.5" />
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="block break-words text-[14px]">{c.name}</span>
                        <span className="flex flex-wrap gap-1.5">
                          <span className={cn(pill, "border-border bg-background font-mono text-muted-foreground")}>{c.id}</span>
                          <span className={cn(pill, c.status === "ACTIVE" ? "border-success/20 bg-success/10 text-success" : "border-warning/20 bg-warning/10 text-warning")}>{c.status}</span>
                          <span className={cn(pill, "border-border bg-background")}>{objectiveName(c.objective)}</span>
                          <span className={cn(pill, "border-border bg-background")}>{c.budgetMode}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {!shown.length && <li className="py-6 text-center text-sm">Nenhuma campanha encontrada nessa conta.</li>}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// special category: several at once, each with its explanation in the "?"; the list stays open when checking
function CategoryPicker({ value, onChange, disabled }: { value: Cat[]; onChange: (v: Cat[]) => void; disabled?: boolean }) {
  // read when the step opens: unchecking the legacy one doesn't remove it from the list immediately (it can be rechecked and focus isn't lost)
  const [options] = useState(() => [...CATEGORIES, ...LEGACY_CATEGORIES.filter(([v]) => value.includes(v))]);
  const names = options.filter(([v]) => value.includes(v)).map(([, l]) => l).join(", ");
  return (
    <Popover.Root>
      <Popover.Trigger aria-label="Categoria especial" disabled={disabled} className={cn(selectTrigger, "h-auto min-h-[34px] flex-1 focus-visible:ring-1 focus-visible:ring-ring")}>
        <span className={cn("whitespace-normal", !names && "text-muted-foreground")}>{names || "Declarar categoria se aplicável"}</span>
        <IconChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup className={cn(popupBox, "w-[var(--anchor-width)] space-y-0.5 p-1")}>
            {options.map(([v, l, Icon, d]) => {
              const on = value.includes(v);
              return (
                // like the reference, only the box and the name toggle: clicking the empty area or the icon changes nothing
                <div key={v} className="flex items-center gap-2.5 rounded-[8px] p-2 hover:bg-accent">
                  <label className="flex cursor-pointer">
                    <input id={`cat-${v}`} type="checkbox" className="peer sr-only" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])} />
                    <CheckBox soft on={on} className="peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40" />
                  </label>
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  {/* name and "?" together: the "?" sits 8px after the name, like the reference */}
                  <span className="flex min-w-0 items-center gap-1">
                    <label htmlFor={`cat-${v}`} className="cursor-pointer text-xs font-medium leading-tight">{l}</label>
                    <InfoTip text={d} label={l} />
                  </span>
                </div>
              );
            })}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

const stripAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// special category country: list with search and flag, no preselected country; a single country (picking closes the list and replaces the previous one)
function CountryPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const term = stripAccents(q);
  const shown = term ? COUNTRIES.filter((p) => stripAccents(p.name).includes(term) || p.code.toLowerCase() === term) : COUNTRIES;
  const names = COUNTRIES.filter((p) => value.includes(p.code)).map((p) => `${p.flag} ${p.name}`).join(", ");
  const choose = (code: string) => { onChange([code]); setOpen(false); setQ(""); };
  const { active, setActive, onKeys, listRef } = useHighlight(shown.length, (i) => choose(shown[i].code));
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setActive(0); if (!o) setQ(""); }}>
      {/* the reference's outline button: hover input/50 without fade, text and chevron (inheriting the color) turn white */}
      <Popover.Trigger role="combobox" aria-label="País" className={cn(selectTrigger, "h-9 w-full cursor-pointer bg-input/30 text-sm shadow-xs transition-[color,box-shadow] hover:bg-input/50 hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", !names && "text-muted-foreground")}>
        <span className="truncate">{names || "Selecione seu país"}</span>
        <ChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={search} className={cn(popupBox, "w-max min-w-[260px] max-w-[calc(100vw-2rem)]")}>
            <div onKeyDown={onKeys}><SearchInput ref={search} value={q} onChange={(v) => { setQ(v); setActive(0); }} placeholder="Buscar país..." /></div>
            <ul ref={listRef} role="listbox" aria-label="Países" className="max-h-[300px] overflow-y-auto [scrollbar-width:thin]">
              {shown.map((p, i) => {
                const on = value.includes(p.code);
                return (
                  <li key={p.code} role="option" aria-selected={on}>
                    <button type="button" onMouseMove={() => setActive(i)} onClick={() => choose(p.code)} className={cn("flex h-9 w-full items-center gap-2 rounded-[6px] px-2 text-left text-[14px]", i === active && "bg-accent")}>
                      <span aria-hidden className="text-base">{p.flag}</span>
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      {on && <Check className="size-4 shrink-0 text-primary" />}
                    </button>
                  </li>
                );
              })}
              {!shown.length && <li className="py-6 text-center text-[14px] text-muted-foreground">Nenhum país encontrado</li>}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// bid amount with a decimal keyboard (accepts comma); the draft stores a number
function Decimal({ value, onChange, ...p }: { value?: number; onChange: (v?: number) => void; id: string; placeholder: string }) {
  const show = (v?: number) => (v === undefined ? "" : String(v));
  const parse = (s: string) => num(s.replace(",", "."));
  const [t, setT] = useState(show(value));
  const [prev, setPrev] = useState(value);
  // changed from outside (preset, existing campaign): the text follows
  if (value !== prev) { setPrev(value); if (parse(t) !== value) setT(show(value)); }
  return (
    <input
      type="text" inputMode="decimal" {...p} value={t}
      // like the reference: the comma only becomes a dot when a digit follows ("15," stays as is); with a letter the whole change is rejected
      onChange={(e) => { if (/[^\d.,-]/.test(e.target.value)) return; const s = e.target.value.replace(/,(?=\d)/g, "."); setT(s); onChange(parse(s)); }}
      className="block h-8 w-[120px] rounded-[8px] border border-input bg-input/30 px-3 text-sm shadow-xs outline-none transition-[color,box-shadow] selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
    />
  );
}
