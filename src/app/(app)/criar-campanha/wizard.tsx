"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { buildTargeting, groupsOf } from "@/lib/bulk/plan";
import { publishJob, saveDraft, type Preview } from "./actions";
import { Anuncios } from "./steps/anuncios";
import { Campanha } from "./steps/campanha";
import { Conjuntos } from "./steps/conjuntos";
import { Criativos } from "./steps/criativos";
import type { Draft, Lookups, UI } from "./types";

const PASSOS = ["Criativos", "Campanha", "Conjuntos", "Anúncios"] as const;

const DEFAULTS: Draft = {
  objective: "OUTCOME_SALES",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD",
  campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  naming: { campaign: "{objetivo} | {conta} | {n}", adset: "Conjunto {conjunto_n}", ad: "{criativo} | {anuncio_n}" },
  texts: { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" },
  creatives: [], accounts: [],
};

export function Wizard({ lk, jobId: jobInicial, initial, initialUI }: { lk: Lookups; jobId?: string; initial: Draft; initialUI: UI }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [cfg, setCfg] = useState<Draft>(() => ({ ...DEFAULTS, targeting: buildTargeting(initialUI.tform), ...initial }));
  const [ui, setUi] = useState<UI>(initialUI);
  const [jobId, setJobId] = useState(jobInicial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  const set = (p: Draft) => { setCfg((c) => ({ ...c, ...p })); setPreview(null); };
  const setUI = (p: Partial<UI>) => { setUi((u) => ({ ...u, ...p })); setPreview(null); };
  // grupos derivados da seleção/ordem; só entram quando o nível é GROUPS
  const buildConfig = (): Draft => ({ ...cfg, activateOnPublish: cfg.activateOnPublish ?? false, groups: cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined });
  const ativar = cfg.activateOnPublish ?? false;

  async function salvar(): Promise<string | null> {
    setBusy(true);
    const r = await saveDraft({ ...buildConfig(), _ui: ui } as Draft, jobId);
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return null; }
    setJobId(r.id);
    setMsg({ ok: true, text: "Rascunho salvo." });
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
    router.push("/fila");
  }

  const props = { cfg, set, ui, setUI, lk };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Criar campanha</h1>
      <ol className="flex flex-wrap gap-2">
        {PASSOS.map((p, i) => (
          <li key={p}>
            <button type="button" onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined} className={`rounded-full border px-3 py-1 text-sm ${i === step ? "bg-primary text-primary-foreground" : ""}`}>{i + 1}. {p}</button>
          </li>
        ))}
      </ol>

      {step === 0 && <Criativos {...props} />}
      {step === 1 && <Campanha {...props} />}
      {step === 2 && <Conjuntos {...props} />}
      {step === 3 && <Anuncios {...props} preview={preview} setPreview={setPreview} buildConfig={buildConfig} />}

      {step === 3 && (
        <div className="space-y-2 rounded-xl border p-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={ativar} onChange={(e) => set({ activateOnPublish: e.target.checked })} /> Ativar ao publicar
          </label>
          <p className="text-xs text-muted-foreground">Desmarcado, tudo é criado pausado na Meta.</p>
        </div>
      )}

      {msg && <p role="status" className={`text-sm ${msg.ok ? "" : "text-destructive"}`}>{msg.text}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Voltar</Button>
        {step < 3 && <Button type="button" onClick={() => setStep(step + 1)}>Avançar</Button>}
        <Button type="button" variant="outline" disabled={busy} onClick={() => void salvar()}>Salvar rascunho</Button>
        {step === 3 && (
          <Button type="button" disabled={busy || !preview?.ok} onClick={() => (ativar ? setConfirmando(true) : void publicar())}>Publicar</Button>
        )}
        {step === 3 && !preview?.ok && <span className="text-xs text-muted-foreground">Gere a prévia sem erros para publicar.</span>}
      </div>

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
