"use client";
import { ArrowLeft, ArrowRight, Bookmark, Check, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { coerceBid } from "@/lib/bulk/wizard";
import { buildTargeting, groupsOf } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { createLabel, savedAgo, stepIssue } from "@/lib/bulk/wizard";
import { field } from "./steps/ui";
import { previewJob, publishJob, saveDraft, type Preview } from "./actions";
import { Stepper } from "./stepper";
import { Anuncios } from "./steps/anuncios";
import { Campanha } from "./steps/campanha";
import { Conjuntos } from "./steps/conjuntos";
import { Criativos } from "./steps/criativos";
import { CriativosSelecionados, Painel } from "./steps/painel";
import { Resumo } from "./steps/resumo";
import type { Draft, Lookups, UI } from "./types";
import { Select } from "@/components/app/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const PRESET_KEYS = ["objective", "conversionEvent", "budget", "bidStrategy", "bidAmount", "roasGoal", "creativeLevel", "campaignCount", "campaignsPerCreative", "adSetsPerCampaign", "adsPerCreative", "schedule"] as const;

const DEFAULTS: Draft = {
  objective: "OUTCOME_SALES",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  performanceGoal: "CONVERSIONS",
  attribution: { click: 7, view: 1, engagedView: 0 },
  creativeLevel: "AD",
  campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  naming: { campaign: "{objetivo} | {conta} | {n}", adset: "Conjunto {conjunto_n}", ad: "{criativo} | {anuncio_n}" },
  texts: { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" },
  creatives: [], accounts: [],
};

// estratégia de lance inválida para o objetivo (rascunho/preset antigo) volta a "Mais resultados"; textos sem espaços nas pontas
const normalize = (c: Draft): Draft => ({
  ...c,
  ...(c.existingCampaign && (c.accounts?.length !== 1 || c.creativeLevel === "CAMPAIGN") ? { existingCampaign: undefined } : {}),
  // meta x lance: ROAS mínimo => valor; teto de custo/lance => conversões
  ...(c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && c.objective === "OUTCOME_SALES" ? { performanceGoal: "VALUE" as const } : {}),
  ...(c.performanceGoal === "VALUE" && (c.bidStrategy === "COST_CAP" || c.bidStrategy === "LOWEST_COST_WITH_BID_CAP") ? { performanceGoal: "CONVERSIONS" as const } : {}),
  ...(c.performanceGoal === "VALUE" && c.objective !== "OUTCOME_SALES" ? { performanceGoal: "CONVERSIONS" as const } : {}),
  // horários de veiculação só existem com orçamento total + término
  ...(c.schedule?.hours && (c.budget?.type !== "lifetime" || !c.schedule.end) ? { schedule: { ...c.schedule, hours: undefined } } : {}),
  // beneficiário/pagador (DSA) só existem com segmentação na UE; fora dela o cartão some e um valor incompleto travaria o schema
  ...(c.dsa && !targetsEU(c.targeting) ? { dsa: undefined } : {}),
  ...(c.objective && c.bidStrategy ? { bidStrategy: coerceBid(c.objective, c.bidStrategy) } : {}),
  ...(c.texts ? { texts: { ...c.texts, primaryTexts: c.texts.primaryTexts.map((s) => s.trim()), headlines: c.texts.headlines.map((s) => s.trim()), descriptions: c.texts.descriptions.map((s) => s.trim()) } } : {}),
});

export function Wizard({ lk, jobId: jobInicial, initial, initialUI }: { lk: Lookups; jobId?: string; initial: Draft; initialUI: UI }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [cfg, setCfg] = useState<Draft>(() => normalize({ ...DEFAULTS, targeting: buildTargeting(initialUI.tform), ...initial }));
  const [ui, setUi] = useState<UI>(initialUI);
  const [jobId, setJobId] = useState(jobInicial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const set = (p: Draft) => { setCfg((c) => ({ ...c, ...p })); setPreview(null); };
  const setUI = (p: Partial<UI>) => { setUi((u) => ({ ...u, ...p })); setPreview(null); };
  // grupos derivados da seleção/ordem; só entram quando o nível é GROUPS
  const buildConfig = (): Draft => normalize({ ...cfg, activateOnPublish: cfg.activateOnPublish ?? false, groups: cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined });
  const ativar = cfg.activateOnPublish ?? false;

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);

  // no último passo o resumo se calcula sozinho; qualquer edição zera `preview` e recalcula
  useEffect(() => {
    if (step !== 3 || preview) return;
    let vivo = true;
    const t = setTimeout(async () => {
      setPreviewBusy(true);
      const r = await previewJob(buildConfig());
      if (vivo) { setPreview(r); setPreviewBusy(false); }
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
    // buildConfig depende só de cfg/ui, já listados
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, preview, cfg, ui]);

  async function salvar(): Promise<string | null> {
    setBusy(true);
    const r = await saveDraft({ ...buildConfig(), _ui: ui } as Draft, jobId);
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return null; }
    setJobId(r.id);
    setSavedAt(Date.now());
    toast.success("Rascunho salvo");
    setNow(Date.now());
    setMsg(null);
    if (!jobId) router.replace(`/criar-campanha?rascunho=${r.id}`);
    return r.id;
  }

  async function publicar() {
    setConfirmando(false);
    const id = await salvar();
    if (!id) return;
    setBusy(true);
    const r = await publishJob(id, ativar ? { activateOnPublish: true, confirmActivate: true } : { activateOnPublish: false });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    router.push(`/fila?job=${id}`);
  }

  // preset de campanha: só copia os campos de campanha; lance volta a ser válido para o objetivo
  const aplicarPreset = (id: string) => {
    const d = lk.presets.find((p) => p.id === id)?.data ?? {};
    const patch: Record<string, unknown> = {};
    for (const k of PRESET_KEYS) if (k in d) patch[k] = d[k];
    if (patch.objective || patch.bidStrategy) patch.bidStrategy = coerceBid((patch.objective ?? cfg.objective ?? "OUTCOME_SALES") as NonNullable<Draft["objective"]>, (patch.bidStrategy ?? cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP") as NonNullable<Draft["bidStrategy"]>);
    set(patch as Draft);
  };

  const last = step === 3;
  const issue = stepIssue(step, cfg, !!ui.existingOn && !cfg.existingCampaign) ?? (last ? (preview?.ok ? null : preview ? preview.errors[0] : "Calculando o resumo…") : null);
  const props = { cfg, set, ui, setUI, lk };
  const saved = savedAgo(savedAt, now);
  const nCriativos = cfg.creatives?.length ?? 0;

  // única fonte dos handlers: a barra do topo e a do rodapé usam os mesmos botões (larguras da referência em `w`)
  // preset em todos os passos (como na referência); a última opção leva à tela de presets
  const preset = (
    <div className="relative">
      <Bookmark aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Select aria-label="Selecionar preset" className={`${field} h-8 w-[180px] pl-8 pr-2.5 text-[13px] font-medium`} value="" onChange={(e) => { const v = e.target.value; if (v === "__gerenciar") router.push("/presets"); else if (v) aplicarPreset(v); }}>
        <option value="">Selecionar preset</option>
        {lk.presets.filter((p) => p.kind === "campaign").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        <option value="__gerenciar">Gerenciar presets…</option>
      </Select>
    </div>
  );
  const btnSalvar = (w: string) => <Button type="button" variant="outline" className={`text-[14px] ${w}`} disabled={busy} onClick={() => void salvar()}><Save /> Salvar rascunho</Button>;
  const btnVoltar = (w: string) => <Button type="button" variant="outline" className={`text-[14px] ${w}`} disabled={step === 0 || busy} onClick={() => setStep(step - 1)}><ArrowLeft /> Voltar</Button>;
  // com pendência o botão fica apagado e, ao clicar, diz o que falta (aviso no canto, como na referência)
  const avancar = () => {
    if (issue) { toast.error(issue); return; }
    if (!last) setStep(step + 1);
    else if (ativar) setConfirmando(true);
    else void publicar();
  };
  const btnAvancar = (label: string, w: string) => (
    <Button type="button" title={issue ?? undefined} aria-disabled={!!issue || undefined} disabled={busy} onClick={avancar}
      className={cn("text-[14px]", w, last && "bg-emerald-500 text-white hover:bg-emerald-500/85", issue && "opacity-50")}>
      {last ? <><Check /> {busy ? "Aguarde..." : createLabel(preview?.ok ? preview.totals.campaigns : undefined)}</> : <>{label} <ArrowRight /></>}
    </Button>
  );

  return (
    <div className="flex min-h-[calc(100svh-6.5rem)] flex-col gap-3">
      <h1 className="sr-only">Criar campanha</h1>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="pt-9 text-[13px] text-muted-foreground">Passo {step + 1} de 4</p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {preset}
          {btnSalvar("min-w-[152px]")}
          {saved && <span className="text-[11px] text-muted-foreground" aria-live="polite">{saved}</span>}
          {btnVoltar("min-w-[90px]")}
          {btnAvancar("Continuar", "min-w-[113px]")}
        </div>
      </div>
      <Stepper step={step} onGo={setStep} ok={[0, 1, 2, 3].map((i) => !stepIssue(i, cfg, !!ui.existingOn && !cfg.existingCampaign))} />

      {/* coluna principal flexível + coluna direita fixa de 380px (no 1º passo sem criativo fica vazia, mas reservada) */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div key={step} className="animate-in fade-in-0 slide-in-from-right-2 min-w-0 space-y-3 duration-200">
          {step === 0 && <Criativos {...props} />}
          {step === 1 && <Campanha {...props} />}
          {step === 2 && <Conjuntos {...props} />}
          {step === 3 && (
            <>
              <Anuncios {...props} />
              <Resumo preview={preview} busy={previewBusy} cfg={cfg} onRefresh={() => setPreview(null)} />
            </>
          )}
        </div>
        {/* grudada ao rolar; altura até a barra de baixo, com a lista de criativos rolando por dentro */}
        {(step > 0 || nCriativos > 0) && <div className="flex flex-col gap-3 lg:sticky lg:top-16 lg:h-[calc(100svh-320px)] lg:min-h-[480px]">
          {step > 0 && <Painel cfg={cfg} ui={ui} lk={lk} />}
          <CriativosSelecionados cfg={cfg} lk={lk} onRemove={(id) => set({ creatives: (cfg.creatives ?? []).filter((x) => x !== id) })} />
        </div>}
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/8 pt-4">
        <div className="flex items-center gap-2">{btnSalvar("min-w-[158px]")}{btnVoltar("min-w-[96px]")}</div>
        {btnAvancar("Próximo", "min-w-[109px]")}
      </div>

      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "" : "text-destructive"}`}>{msg.text}</p>}

      {confirmando && (
        <div role="dialog" aria-modal="true" aria-label="Confirmar ativação" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-md space-y-3 rounded-xl border bg-background p-5">
            <h2 className="font-medium">Ativar ao publicar?</h2>
            <p className="text-sm">As campanhas vão começar a gastar assim que forem criadas.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirmando(false)}>Cancelar</Button>
              <Button type="button" variant="destructive" onClick={() => void publicar()}>Publicar e ativar</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
