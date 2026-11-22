"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { previewJob, type Preview } from "../actions";
import type { Draft, StepProps } from "../types";
import { area, field, Field, Section } from "./ui";

const CTAS = ["LEARN_MORE", "SHOP_NOW", "SIGN_UP", "CONTACT_US", "GET_OFFER", "BOOK_TRAVEL", "DOWNLOAD", "SUBSCRIBE", "WATCH_MORE", "NO_BUTTON"];
const linhas = (v: string) => v.split("\n");
const PAGE = 50;
const NIVEL = { campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" } as const;

export function Anuncios({ cfg, set, lk, preview, setPreview, buildConfig }: StepProps & { preview: Preview | null; setPreview: (p: Preview | null) => void; buildConfig: () => Draft }) {
  const t = cfg.texts ?? { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" };
  const setT = (p: Partial<typeof t>) => set({ texts: { ...t, ...p } });
  const [busy, setBusy] = useState(false);
  const [pg, setPg] = useState(0);
  const [ver, setVer] = useState(0); // remonta as caixas de texto quando um preset as substitui
  const [aberto, setAberto] = useState(false);
  const accounts = cfg.accounts ?? [];

  async function gerar() {
    setBusy(true);
    setPreview(await previewJob(buildConfig()));
    setPg(0);
    setBusy(false);
  }
  const lista = preview?.ok ? preview.names : [];
  const ordenado = (txt: string) => txt.split("\n").map((s) => s.trim()).filter(Boolean);

  return (
    <div className="space-y-4">
      <Section title="Preset de textos">
        <select className={`${field} w-full sm:w-72`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ texts: p.data as Draft["texts"] }); setVer(ver + 1); } }}>
          <option value="">Aplicar preset…</option>
          {lk.presets.filter((p) => p.kind === "text").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Section>

      <Section title="Textos do anúncio">
        <p className="text-xs text-muted-foreground">Uma opção por linha; a Meta testa as combinações.</p>
        <Field label="Textos principais"><textarea className={area} defaultValue={t.primaryTexts.join("\n")} key={ver} onChange={(e) => setT({ primaryTexts: ordenado(e.target.value) })} /></Field>
        <Field label="Títulos"><textarea className={area} defaultValue={t.headlines.join("\n")} key={ver} onChange={(e) => setT({ headlines: ordenado(e.target.value) })} /></Field>
        <Field label="Descrições"><textarea className={area} defaultValue={t.descriptions.join("\n")} key={ver} onChange={(e) => setT({ descriptions: ordenado(e.target.value) })} /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="URL de destino (padrão)"><input type="url" className={`${field} w-full`} value={t.url} onChange={(e) => setT({ url: e.target.value })} placeholder="https://" /></Field>
          <Field label="Link exibido"><input className={`${field} w-full`} value={t.displayLink ?? ""} onChange={(e) => setT({ displayLink: e.target.value || undefined })} /></Field>
          <Field label="Botão (CTA)">
            <select className={`${field} w-full`} value={t.cta} onChange={(e) => setT({ cta: e.target.value })}>{CTAS.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
        </div>
      </Section>

      {accounts.length > 0 && (
        <Section title="URL por conta (opcional)">
          <ul className="space-y-2">
            {accounts.map((a) => (
              <li key={a.adAccountId} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-56 truncate">{lk.accounts.find((x) => x.id === a.adAccountId)?.name ?? a.adAccountId}</span>
                <input type="url" placeholder="Usar a URL padrão" className={`${field} min-w-64 flex-1`} value={a.url ?? ""} onChange={(e) => set({ accounts: accounts.map((x) => (x.adAccountId === a.adAccountId ? { ...x, url: e.target.value } : x)) })} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Prévia do que será criado">
        <Button type="button" variant="outline" disabled={busy} onClick={() => void gerar()}>{busy ? "Calculando…" : preview ? "Atualizar prévia" : "Gerar prévia"}</Button>
        {preview && !preview.ok && (
          <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        )}
        {preview?.ok && (
          <div className="space-y-3">
            <p className="text-sm"><b>{preview.totals.campaigns}</b> campanhas · <b>{preview.totals.adsets}</b> conjuntos · <b>{preview.totals.ads}</b> anúncios</p>
            <div>
              <div className="text-sm font-medium">Orçamento somado por conta</div>
              <ul className="text-sm">{preview.budgets.map((b) => <li key={b.id}>{b.name}: {b.label} {cfg.budget?.type === "lifetime" ? "no total" : "por dia"}</li>)}</ul>
            </div>
            {preview.warnings.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-amber-600">{preview.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            <button type="button" className="text-sm underline" onClick={() => setAberto(!aberto)}>{aberto ? "Ocultar nomes" : `Ver os ${lista.length} nomes`}</button>
            {aberto && (
              <div className="space-y-2">
                <ul className="max-h-80 overflow-auto rounded-lg border text-xs">
                  {lista.slice(pg * PAGE, (pg + 1) * PAGE).map((n, i) => <li key={i} className="border-b px-2 py-1 last:border-0"><span className="text-muted-foreground">{NIVEL[n.level as keyof typeof NIVEL]} · {n.account}</span><br />{n.name}</li>)}
                </ul>
                <div className="flex items-center gap-2 text-sm">
                  <Button type="button" size="xs" variant="outline" disabled={pg === 0} onClick={() => setPg(pg - 1)}>Anterior</Button>
                  <span>{pg + 1} / {Math.ceil(lista.length / PAGE)}</span>
                  <Button type="button" size="xs" variant="outline" disabled={(pg + 1) * PAGE >= lista.length} onClick={() => setPg(pg + 1)}>Próxima</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}
