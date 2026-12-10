"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { Tip } from "@/components/tip";
import { IconArrowLeft, IconArrowRight, IconCheck, IconDeviceFloppy } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { buildTargeting, groupsOf } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { nowIn, coerceBid, createLabel, stepIssues, structureSummary } from "@/lib/bulk/wizard";
import { filterActivePoolPages, findBlacklistedDraftPages } from "@/lib/page-pools";
import { cn } from "@/lib/utils";
import { previewJob, publishJob, saveDraft, checkTokens, type Preview } from "./actions";
import { Stepper } from "./stepper";
import { Ads } from "./steps/ads";
import { Campaign } from "./steps/campaign";
import { AdSets } from "./steps/ad-sets";
import { Creatives, DEFAULT_CREATIVE_FILTERS, type CreativeFilters } from "./steps/creatives";
import { SelectedCreatives, SummaryPanel } from "./steps/summary-panel";
import { PresetMenu } from "./steps/preset-menu";
import { Summary } from "./steps/summary";
import { Switch } from "./steps/ui";
import type { Draft, Lookups, UI } from "./types";

const NO_CREATIVE = "Selecione pelo menos um criativo na etapa de Criativos. Só o modo Catálogo dispensa criativos.";
// form stored in the browser while there is no draft on the server (F5 brings the data back; the step goes back to 1)
const LOCAL = "adsforge:criar-campanha";

const PRESET_KEYS = ["objective", "conversionEvent", "budget", "bidStrategy", "bidAmount", "roasGoal", "creativeLevel", "campaignCount", "campaignsPerCreative", "adSetsPerCampaign", "adsPerCreative", "schedule"] as const;

const DEFAULTS: Draft = {
  objective: "OUTCOME_SALES",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  performanceGoal: "CONVERSIONS",
  attribution: { click: 1, view: 1, engagedView: 0 },
  creativeLevel: "AD",
  campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  // names start empty, like the reference (step 2 asks for the campaign's); empty ad set = "[criativo]_CJ01" and empty ad = creative name (expand.ts)
  naming: { campaign: "", adset: "", ad: "" },
  texts: { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" },
  urlTags: "utm_source=FB&utm_campaign={{campaign.id}}&utm_medium={{adset.id}}&utm_content={{ad.id}}&utm_term={{placement}}",
  creatives: [], accounts: [],
};

// a bid strategy invalid for the objective (old draft/preset) falls back to "Mais resultados"; texts trimmed
const normalize = (c: Draft): Draft => ({
  ...c,
  ...(c.existingCampaign && (c.accounts?.length !== 1 || c.creativeLevel === "CAMPAIGN") ? { existingCampaign: undefined } : {}),
  // goal x bid: minimum ROAS => value; cost/bid cap => conversions
  ...(c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && c.objective === "OUTCOME_SALES" ? { performanceGoal: "VALUE" as const } : {}),
  ...(c.performanceGoal === "VALUE" && (c.bidStrategy === "COST_CAP" || c.bidStrategy === "LOWEST_COST_WITH_BID_CAP") ? { performanceGoal: "CONVERSIONS" as const } : {}),
  ...(c.performanceGoal === "VALUE" && (c.objective !== "OUTCOME_SALES" || c.catalog) ? { performanceGoal: "CONVERSIONS" as const } : {}),
  // catalog only exists in Sales, without an existing campaign
  ...(c.catalog && (c.objective !== "OUTCOME_SALES" || c.existingCampaign) ? { catalog: undefined } : {}),
  // delivery hours only exist with a lifetime budget + end date
  ...(c.schedule?.hours && (c.budget?.type !== "lifetime" || !c.schedule.end) ? { schedule: { ...c.schedule, hours: undefined } } : {}),
  // beneficiary/payer (DSA) only exist with EU targeting; outside it the card disappears and an incomplete value would block the schema
  ...(c.dsa && !targetsEU(c.targeting) ? { dsa: undefined } : {}),
  ...(c.objective && c.bidStrategy ? { bidStrategy: coerceBid(c.objective, c.bidStrategy) } : {}),
  ...(c.texts ? { texts: { ...c.texts, primaryTexts: c.texts.primaryTexts.map((s) => s.trim()), headlines: c.texts.headlines.map((s) => s.trim()), descriptions: c.texts.descriptions.map((s) => s.trim()) } } : {}),
});

type WizardProps = { lk: Lookups; jobId?: string; initial: Draft; initialUI: UI };

// cacheComponents keeps the previous screen hidden (Activity): without the key, "Reutilizar configuração" and "Continuar editando"
// reopened the old wizard (another draft in state, review open). bfcacheId changes on every push coming from another screen and
// stays the same when saving only swaps ?rascunho= and on browser back/forward
export function Wizard(p: WizardProps) {
  const { bfcacheId } = useRouter();
  return <WizardScreen key={bfcacheId} {...p} />;
}

function WizardScreen({ lk, jobId: initialJobId, initial, initialUI }: WizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [presetId, setPresetId] = useState<string | null>(null);
  const [cfg, setCfg] = useState<Draft>(() => normalize({ ...DEFAULTS, targeting: buildTargeting(initialUI.tform), ...initial }));
  const [ui, setUi] = useState<UI>(() => ({ ...initialUI, semEquivalente: undefined })); // the notice leaves the draft on the next save
  const [filters, setF] = useState<CreativeFilters>(DEFAULT_CREATIVE_FILTERS);
  const [jobId, setJobId] = useState(initialJobId);
  const [isWarmupTest, setIsWarmupTest] = useState(() => Boolean((initial as { _isWarmupTest?: boolean })._isWarmupTest));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false); // review dialog before creating
  const [attempted, setAttempted] = useState(false); // clicked "Criar Campanha" with something pending: the fields show the error
  const [ready, setReady] = useState(false); // already read the form stored in the browser
  const [now, setNow] = useState(() => Date.now());

  const set = (p: Draft) => { setCfg((c) => ({ ...c, ...p })); setPreview(null); };
  const setUI = (p: Partial<UI>) => { setUi((u) => ({ ...u, ...p })); setPreview(null); };
  const setFilters = (p: Partial<CreativeFilters>) => setF((f) => ({ ...f, ...p }));
  // groups derived from the selection/order; only included when the level is GROUPS; with an existing campaign the name stays empty (expand uses its own)
  const buildConfig = (): Draft => normalize({ ...cfg, activateOnPublish: cfg.activateOnPublish ?? false, groups: cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined });
  const activate = cfg.activateOnPublish ?? false;

  // campaign preset: only copies the campaign fields; the bid becomes valid for the objective again and normalize fixes the goal
  // for the bid (minimum ROAS => value), otherwise the Campaign step gets stuck with a goal that lives in the next step
  const applyPreset = (id: string) => {
    const p = lk.presets.find((x) => x.id === id);
    const d = p?.data ?? {};
    const patch: Record<string, unknown> = {};
    for (const k of PRESET_KEYS) if (k in d) patch[k] = d[k];
    if (patch.objective || patch.bidStrategy) patch.bidStrategy = coerceBid((patch.objective ?? cfg.objective ?? "OUTCOME_SALES") as NonNullable<Draft["objective"]>, (patch.bidStrategy ?? cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP") as NonNullable<Draft["bidStrategy"]>);
    setCfg((c) => normalize({ ...c, ...patch } as Draft));
    setPreview(null);
    setPresetId(id);
    if (p) toast.success(`Preset "${p.name}" aplicado!`, { id: "preset-aplicado" }); // id: strict mode's double effect (dev) doesn't repeat the notice
  };

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);

  // without a draft on the server, the form comes back from the browser (selection, view and step data)
  useEffect(() => {
    // draft from "Reutilizar configuração" with another profile: warns about what had no equivalent there
    const missing = initialUI.semEquivalente;
    if (missing?.length) toast.warning("Itens sem equivalente no novo perfil", { id: "sem-equivalente", description: `${missing.join(", ")}. Selecione de novo no assistente.` });
    const conns = new Map(lk.accounts.map((x) => [x.id, x.connectionId]));
    const blHits = findBlacklistedDraftPages(initial.accounts ?? [], lk.blacklistedPages, conns);
    if (blHits.length) {
      toast.warning("Página em blacklist no rascunho", {
        id: "rascunho-blacklist",
        description: `${blHits.map((h) => h.name).join(", ")}. Substitua no passo Anúncios antes de publicar.`,
      });
    }
    if (!initialJobId) {
      let restored = false;
      let onlyCreatives = false; // the Library's "Criar campanha" without a stored form saves only {cfg:{creatives}}: still a new campaign
      try {
        const s = JSON.parse(localStorage.getItem(LOCAL) ?? "null") as { cfg?: Draft; ui?: UI; view?: CreativeFilters["view"] } | null;
        onlyCreatives = !!s?.cfg && !s.ui && Object.keys(s.cfg).every((k) => k === "creatives");
        if (s?.cfg) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
          setCfg(normalize({ ...DEFAULTS, targeting: buildTargeting((s.ui ?? initialUI).tform), ...s.cfg }));
          if (s.ui) setUi(s.ui);
          if (s.view) setF((f) => ({ ...f, view: s.view! }));
          restored = true;
        }
      } catch { /* invalid stored data: start from scratch */ }
      // new campaign: the default preset (the most recent one marked as default) comes already applied, like the reference
      const defaultPreset = restored && !onlyCreatives ? undefined : lk.presets.filter((p) => p.kind === "campaign" && p.data.isDefault === true).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (defaultPreset) applyPreset(defaultPreset.id);
    }
    setReady(true);
    // only when the screen opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready && !jobId) localStorage.setItem(LOCAL, JSON.stringify({ cfg, ui, view: filters.view }));
  }, [ready, jobId, cfg, ui, filters.view]);

  // like the reference: the browser asks before reloading or closing the tab; leaving via the menu and coming back reopens at step 1
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); setStep(0); setReviewOpen(false); }; // going back via the browser doesn't reopen the review
  }, []);

  // on the last step the summary computes itself; any edit clears `preview` and recomputes
  useEffect(() => {
    if (step !== 3 || preview) return;
    let alive = true;
    const t = setTimeout(async () => {
      setPreviewBusy(true);
      const r = await previewJob(buildConfig());
      if (alive) { setPreview(r); setPreviewBusy(false); }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
    // buildConfig depends only on cfg/ui, already listed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, preview, cfg, ui]);

  // publishing also saves the draft, but without the "Rascunho salvo" notice or the URL swap (goes straight to the queue)
  async function save(publishing = false): Promise<string | null> {
    setBusy(true);
    try {
      const r = await saveDraft({ ...buildConfig(), _ui: ui, ...(isWarmupTest ? { _isWarmupTest: true } : {}) } as Draft, jobId, { isWarmupTest });
      if (!r.ok) { toast.error(r.error || "Erro ao salvar rascunho"); return null; }
      setJobId(r.id);
      localStorage.removeItem(LOCAL); // from here on the server draft is what counts
      if (publishing) return r.id;
      toast.success("Rascunho salvo", { description: "Você pode continuar editando a qualquer momento pela fila" });
      if (!jobId) router.replace(`/criar-campanha?rascunho=${r.id}`);
      return r.id;
    } catch {
      toast.error("Erro ao salvar rascunho");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (busy) return;
    const id = await save(true);
    if (!id) return;
    setBusy(true);
    const r = await publishJob(id, activate ? { activateOnPublish: true, confirmActivate: true, isWarmupTest } : { activateOnPublish: false, isWarmupTest });
    setBusy(false);
    // failed: the draft stays saved, so the URL now points to it (F5 doesn't lose the form)
    if (!r.ok) { if (!jobId) router.replace(`/criar-campanha?rascunho=${id}`); setReviewOpen(false); return setMsg(r.error); }
    if (r.notices?.length) toast.warning("Limite de anúncios por página", { duration: 10000, description: r.notices.slice(0, 3).join(" · ") + (r.notices.length > 3 ? ` · e mais ${r.notices.length - 3}` : "") });
    localStorage.removeItem(LOCAL);
    router.push(`/fila?job=${id}`);
  }

  const presetData = () => {
    const c = buildConfig() as Record<string, unknown>;
    return Object.fromEntries(PRESET_KEYS.filter((k) => c[k] !== undefined).map((k) => [k, c[k]]));
  };

  const last = step === 3;
  const creativeCount = cfg.creatives?.length ?? 0;
  // current time in each account's timezone (start in the past / 24 h minimum)
  const nows = (cfg.accounts ?? []).map((a) => nowIn(now, cfg.schedule?.tz === "single" ? lk.memberTimezone : lk.accounts.find((x) => x.id === a.adAccountId)?.timezone));
  // like the reference, step 1 never blocks: without a creative it's the following steps' "Continuar" that is dimmed
  const baseBlockers = step === 0 ? [] : !creativeCount && !cfg.catalog ? [NO_CREATIVE] : stepIssues(step, cfg, !!ui.existingOn && !cfg.existingCampaign, nows);
  const extraBlockers: string[] = [];
  if (step === 3) {
    const conns = new Map(lk.accounts.map((x) => [x.id, x.connectionId]));
    if (findBlacklistedDraftPages(cfg.accounts ?? [], lk.blacklistedPages, conns).length > 0) {
      extraBlockers.push("Há página na blacklist selecionada; escolha outra página ou um pool.");
    }
    const emptyPool = (cfg.accounts ?? []).some((a) => {
      if (!a.pagePoolId) return false;
      const pl = lk.pagePools.find((x) => x.id === a.pagePoolId);
      const conn = conns.get(a.adAccountId);
      return !pl || filterActivePoolPages(pl.items, { connectionId: conn, requireCanAdvertise: true }).length === 0;
    });
    if (emptyPool) extraBlockers.push("Há um pool de páginas sem páginas ativas disponíveis nesta conexão.");
  }
  const blockers = [...baseBlockers, ...extraBlockers];
  // the plan recomputing doesn't block "Criar Campanha" (the reference doesn't change the button): the review waits for it
  const issues = blockers.length ? blockers : last && preview && !preview.ok ? preview.errors : [];
  const issue = issues.length > 0;
  const props = { cfg, set, ui, setUI, lk };

  const go = (i: number) => { setStep(i); setVisited((v) => new Set(v).add(i)); };
  // stepper: only already visited steps; going forward, the current step must be complete
  const goTo = (i: number) => {
    if (i === step || !visited.has(i)) return;
    if (i > step && issue) return void toast.warning("Complete a configuração desta etapa antes de avançar");
    go(i);
  };

  // single source of handlers: the top bar and the footer use the same buttons (the reference's widths in `w`)
  // icon with mr-2/ml-2 besides the gap: 14px to the text on top (px-2.5) and 16px in the footer (gap-2 px-3)
  const pad = (footer?: boolean) => (footer ? "gap-2 px-3" : "px-2.5");
  // in the mobile footer (fixed, 358px usable) Save shows only the icon
  const saveButton = (w: string, footer?: boolean) => <Button type="button" variant="outline" aria-label="Salvar rascunho" className={cn(w, pad(footer))} disabled={busy} onClick={() => void save()}>{busy ? <Loader2 className={cn("mr-2 animate-spin", footer && "max-md:mr-0")} /> : <IconDeviceFloppy className={cn("mr-2", footer && "max-md:mr-0")} />}<span className={cn(footer && "max-md:sr-only")}>Salvar rascunho</span></Button>;
  // like the reference, Back smoothly scrolls the content area to the top (Continue doesn't scroll);
  // flushSync: scrolling starts with the new step already on screen, without the height cut interrupting the animation
  const goBack = () => { flushSync(() => go(step - 1)); document.querySelector("main")?.parentElement?.scrollTo({ top: 0, behavior: "smooth" }); };
  const backButton = (w: string, footer?: boolean) => <Button type="button" variant="outline" className={cn(w, pad(footer))} disabled={step === 0 || busy} onClick={goBack}><IconArrowLeft className="mr-2" />Voltar</Button>;
  // steps 1-3: with something pending the button is dimmed (no click) and the white tip below lists what's missing.
  // last step: stays clickable; the click warns, marks the fields and scrolls to the first pending one
  const advance = async () => {
    if (!last) {
      if (issue) return;
      // like the reference, leaving step 1 via the button checks the tokens (the stepper goes straight); an expired profile only warns
      if (step === 0) {
        const id = toast.loading("Verificando tokens...");
        const r = await checkTokens((cfg.accounts ?? []).map((a) => a.adAccountId)).catch(() => null);
        toast.dismiss(id);
        if (r && !r.ok) toast.error(r.error);
      }
      return go(step + 1);
    }
    if (issues.length) {
      setAttempted(true);
      toast.warning("Complete a configuração desta etapa antes de criar as campanhas");
      requestAnimationFrame(() => document.querySelector("main [aria-invalid=\"true\"]")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    setReviewOpen(true);
  };
  // while the plan recomputes, the count comes from the local structure (the label doesn't flicker between "Criar N Campanhas" and "Criar Campanha")
  const finalLabel = createLabel(preview?.ok ? preview.totals.campaigns : structureSummary(cfg, cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined)?.campaigns);
  // without the Button's transparent border: 113/109 (next) and 151/157 (create), like the reference
  const nextButton = (label: string, w: string, footer?: boolean) => (
    <Tip side="bottom" sideOffset={10} className="max-w-[300px]" text={issues.length > 0 && <ul className="space-y-1 text-xs">{issues.map((t) => <li key={t}>{t}</li>)}</ul>}>
      {last ? (
        <Button type="button" disabled={busy} aria-disabled={issue || undefined} onClick={() => void advance()}
          className={cn("border-0 bg-success text-[#06210f] hover:bg-success/90 aria-disabled:opacity-50 aria-disabled:hover:bg-success", w, pad(footer))}>
          {busy ? <><Loader2 className="mr-2 animate-spin" />Criando...</> : <><IconCheck className="mr-2" />{finalLabel}</>}
        </Button>
      ) : (
        <Button type="button" disabled={busy || issue} focusableWhenDisabled={issue} onClick={() => void advance()}
          className={cn("border-0 data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[disabled]:hover:bg-primary", w, pad(footer))}>
          {label}<IconArrowRight className="ml-2" />
        </Button>
      )}
    </Tip>
  );

  return (
    // reference: the wizard reaches the bottom of the screen without a scrollbar; 8px remain below on step 1 and 16px on the others (main has 24)
    <div className={cn("flex flex-col", step === 0 ? "min-h-[calc(100svh-6rem)] lg:-mb-4" : "min-h-[calc(100svh-6.5rem)] lg:-mb-2")}>
      {/* reference: buttons 8px below the top bar on step 1 and 16px on the others (main has 24px); "Passo" on its own line */}
      <div className={cn("mb-4 flex flex-col gap-1", step === 0 ? "-mt-2 lg:-mt-4" : "lg:-mt-2")}>
        {/* preset 12px before the Salvar/Voltar/Continuar group, which has 8px between them */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <PresetMenu presets={lk.presets.filter((p) => p.kind === "campaign")} applied={presetId} onApply={applyPreset} onClear={() => setPresetId(null)} getData={presetData} onSaved={setPresetId} />
          {/* on mobile these buttons are only in the fixed footer */}
          <div className="flex items-center gap-1.5 max-md:hidden sm:gap-2">
            {saveButton("min-w-[152px]")}
            {backButton("min-w-[90px]")}
            {nextButton("Continuar", "min-w-[113px]")}
          </div>
        </div>
        <p className="text-sm text-muted-foreground max-md:hidden">Passo {step + 1} de 4</p>
      </div>
      <div className="mb-5"><Stepper step={step} onGo={goTo} visited={visited} /></div>

      {/* main column + right column (340px up to 1280, 380px after; hidden below 1024, like the reference); the right one
          follows the left one's height and the creatives list scrolls inside; instant step switch */}
      <div className="grid flex-1 content-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:content-normal xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-3">
          {/* below 1024px the right column disappears: the summary becomes a collapsible block above the step */}
          {step > 0 && (
            <details className="group rounded-xl border border-border bg-card lg:hidden">
              <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">Resumo do lote<span className="text-xs text-muted-foreground group-open:hidden">mostrar</span><span className="hidden text-xs text-muted-foreground group-open:inline">esconder</span></summary>
              <div className="border-t border-border p-3"><SummaryPanel cfg={cfg} ui={ui} lk={lk} /></div>
            </details>
          )}
          {step === 0 && <Creatives {...props} filters={filters} setFilters={setFilters} />}
          {step === 1 && <Campaign {...props} />}
          {step === 2 && <AdSets {...props} />}
          {step === 3 && <Ads {...props} attempted={attempted} />}
        </div>
        {(step > 0 || creativeCount > 0) && (
          <div className="relative hidden lg:block">
            <div className="flex flex-col gap-3 lg:absolute lg:inset-0 lg:overflow-hidden">
              {step > 0 && <SummaryPanel cfg={cfg} ui={ui} lk={lk} />}
              {creativeCount > 0 && <SelectedCreatives cfg={cfg} lk={lk} onRemove={(id) => set({ creatives: (cfg.creatives ?? []).filter((x) => x !== id) })} />}
            </div>
          </div>
        )}
      </div>

      {msg && <p role="alert" className="mt-3 text-sm text-destructive">{msg}</p>}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 pb-[max(5.5rem,env(safe-area-inset-bottom))] max-md:sticky max-md:bottom-0 max-md:z-40 max-md:-mx-4 max-md:mt-4 max-md:-mb-[calc(5.5rem+env(safe-area-inset-bottom))] max-md:flex-nowrap max-md:bg-sidebar/95 max-md:px-4 max-md:pt-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-md:backdrop-blur">
        <div className="flex items-center gap-2">{saveButton("md:min-w-[158px]", true)}{backButton("min-w-[96px]", true)}</div>
        {nextButton("Próximo", "min-w-[109px]", true)}
      </div>

      {/* review before creating (paused or active): full summary, status and Voltar / Salvar rascunho / Criar (Ctrl+Enter) */}
      <Dialog.Root open={reviewOpen} onOpenChange={(o) => { if (!busy) setReviewOpen(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (preview?.ok) void publish(); } }}
            className="fixed left-1/2 top-1/2 z-50 flex h-[90vh] w-[min(1024px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[14px] border border-border bg-background p-0 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0"
          >
            <div className="px-6 pb-3 pt-5 pr-12">
              <Dialog.Title className="text-lg font-semibold leading-none">Revise antes de criar</Dialog.Title>
              <Dialog.Description className="mt-2 text-sm text-muted-foreground">Confira contas, estrutura, orçamento e nomes. Nada é publicado na Meta até você clicar em {finalLabel}.</Dialog.Description>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">
              <Summary preview={preview} busy={previewBusy} cfg={cfg} config={buildConfig} onRefresh={() => setPreview(null)} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className={cn("flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm", activate ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
                  <Switch on={activate} tone="green" disabled={busy} label="Ativar ao publicar" onChange={(v) => set({ activateOnPublish: v })} />
                  {activate ? "Ativa: as campanhas começam a gastar assim que forem criadas." : "Pausada: as campanhas são criadas sem gastar."}
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-muted/30 px-3 py-2 text-xs">
                  <input
                    type="checkbox"
                    checked={isWarmupTest}
                    disabled={busy}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setIsWarmupTest(on);
                      if (on && activate) set({ activateOnPublish: false });
                    }}
                    className="accent-primary"
                  />
                  <span>Marcar como teste/aquecimento</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Dialog.Close disabled={busy} render={<Button type="button" variant="outline" />}>Voltar</Dialog.Close>
                <Button type="button" variant="outline" disabled={busy} onClick={() => void save()}><IconDeviceFloppy className="mr-2" />Salvar rascunho</Button>
                <Button type="button" disabled={busy || !preview?.ok} onClick={() => void publish()} className="bg-success text-[#06210f] hover:bg-success/90">
                  {busy ? <><Loader2 className="mr-2 animate-spin" />{(preview?.ok ? preview.totals.campaigns : 1) > 1 ? "Criando Campanhas..." : "Criando..."}</> : <><IconCheck className="mr-2" />{finalLabel}</>}
                </Button>
              </div>
            </div>
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
