"use client";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { paginate } from "@/lib/bulk/wizard";
import type { Preview } from "../actions";
import type { Draft } from "../types";
import { PreviaAnuncio } from "./previa-anuncio";
import { Section } from "./ui";

const PAGE = 50;
const NIVEL = { campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" } as const;

export function Resumo({ preview, busy, cfg, config, onRefresh }: { preview: Preview | null; busy: boolean; cfg: Draft; config: () => Draft; onRefresh: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [pg, setPg] = useState(0);
  const lista = preview?.ok ? preview.names : [];
  const page = paginate(lista, pg, PAGE);
  // conteúdo da janela de revisão antes de criar
  return (
    <Section title="Resumo antes de publicar">
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onRefresh}><RefreshCw className={busy ? "animate-spin" : ""} /> {busy ? "Calculando…" : "Atualizar resumo"}</Button>
        <PreviaAnuncio config={config} disabled={busy || !preview?.ok} />
        <span className="text-[11px] text-muted-foreground">{cfg.activateOnPublish ? "Será publicado ATIVO." : "Será publicado pausado."}</span>
      </div>
      {preview && !preview.ok && <ul className="list-disc space-y-1 pl-5 text-[14px] text-destructive">{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      {preview?.ok && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            {([["Campanhas", preview.totals.campaigns], ["Conjuntos", preview.totals.adsets], ["Anúncios", preview.totals.ads]] as const).map(([l, v]) => (
              <div key={l} className="rounded-[10px] border border-border bg-muted/30 p-3 text-center"><div className="text-2xl font-semibold tabular-nums">{v}</div><div className="text-[11px] text-muted-foreground">{l}</div></div>
            ))}
          </div>
          <div className="rounded-[10px] border border-border bg-muted/30 p-3">
            <div className="text-[14px] font-medium">Orçamento somado por conta</div>
            <ul className="mt-1 space-y-0.5 text-[14px]">{preview.budgets.map((b) => <li key={b.id}>{b.name}: {b.label} {cfg.budget?.type === "lifetime" ? "no total" : "por dia"}</li>)}</ul>
          </div>
          {preview.warnings.length > 0 && (
            <ul className="space-y-1 text-[14px] text-amber-500">{preview.warnings.map((w, i) => <li key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{w}</li>)}</ul>
          )}
          <button type="button" aria-expanded={aberto} className="text-[14px] underline" onClick={() => setAberto(!aberto)}>{aberto ? "Ocultar nomes" : `Ver os ${lista.length} nomes`}</button>
          {aberto && (
            <div className="space-y-2">
              <ul className="max-h-80 overflow-auto rounded-lg border border-border text-xs">
                {page.rows.map((n, i) => <li key={i} className="border-b border-border px-2 py-1 last:border-0"><span className="text-muted-foreground">{NIVEL[n.level as keyof typeof NIVEL]} · {n.account}</span><br />{n.name}</li>)}
              </ul>
              <div className="flex items-center gap-2 text-[14px]">
                <Button type="button" size="xs" variant="outline" disabled={page.page === 0} onClick={() => setPg(page.page - 1)}>Anterior</Button>
                <span>{page.page + 1} / {page.pages}</span>
                <Button type="button" size="xs" variant="outline" disabled={page.page >= page.pages - 1} onClick={() => setPg(page.page + 1)}>Próxima</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
