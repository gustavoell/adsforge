"use client";
import { Loader2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { OWNERSHIP_LABEL, STATUS_CONTA } from "@/lib/contas";
import { formatMinor } from "@/lib/naming";
import { cn } from "@/lib/utils";
import { editarConta } from "./actions";
import { metricasConta } from "./ferramentas-actions";
import type { ContaRow } from "./contas-view";

const quando = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR") : "nunca");

export function EditarApelido({ conta, onClose }: { conta: ContaRow | null; onClose: () => void }) {
  const [busy, start] = useTransition();
  const [val, setVal] = useState<{ id: string; v: string } | null>(null);
  const v = val && val.id === conta?.id ? val.v : conta?.nickname ?? "";
  return (
    <Modal
      open={!!conta} onClose={onClose} title="Editar apelido" className="max-w-md" finishLabel="Salvar" busy={busy}
      onFinish={() => start(async () => { const fd = new FormData(); fd.set("id", conta!.id); fd.set("nickname", v); await editarConta(fd); setVal(null); onClose(); })}
    >
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">{conta?.name}</span>
        <input data-autofocus value={v} maxLength={80} placeholder="Apelido" onChange={(e) => setVal({ id: conta!.id, v: e.target.value })} className="h-9 w-full rounded-lg border border-white/8 bg-secondary px-3" />
      </label>
    </Modal>
  );
}

export function DetalhesConta({ conta, onClose }: { conta: ContaRow | null; onClose: () => void }) {
  const [tab, setTab] = useState<"m" | "d">("m");
  const [m, setM] = useState<{ id: string; r: Awaited<ReturnType<typeof metricasConta>> } | null>(null);
  const c = conta;
  // lê as métricas ao abrir (uma chamada de insights); trocar de conta descarta a leitura anterior
  useEffect(() => {
    if (!c) return;
    let vivo = true;
    void metricasConta(c.id).then((r) => { if (vivo) setM({ id: c.id, r }); });
    return () => { vivo = false; };
  }, [c]);
  const atual = m && m.id === c?.id ? m.r : null;
  const box = (label: string, value: string) => (
    <div className="rounded-xl border border-white/8 bg-muted/30 p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-lg font-semibold tabular-nums">{value}</div></div>
  );
  const nf = (n: number, d = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: c?.currency ?? "BRL" });
  return (
    <Modal open={!!c} onClose={onClose} title="Detalhes da conta" className="max-w-xl" finishLabel="Fechar" onFinish={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{c?.nickname || c?.name}: números e dados da conta</p>
        <div role="tablist" className="inline-flex gap-1 rounded-[10px] bg-muted p-[3px]">
          {([["m", "Métricas"], ["d", "Dados"]] as const).map(([id, l]) => (
            <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn("h-[29px] rounded-[8px] px-3 text-sm font-medium transition-colors", tab === id ? "bg-secondary text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{l}</button>
          ))}
        </div>
        {c && (tab === "m" ? (
          <div className="space-y-3">
            {!atual ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando métricas...</p>
            ) : !atual.ok ? (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{atual.error}</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {box("Impressões", nf(atual.m.impressoes))}{box("Alcance", nf(atual.m.alcance))}{box("Cliques", nf(atual.m.cliques))}
                {box("Investimento", moeda(atual.m.investimento))}{box("CTR", `${nf(atual.m.ctr, 2)}%`)}{box("CPC Médio", moeda(atual.m.cpc))}
              </div>
            )}
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-muted/30 p-4">
              <span className="text-sm font-medium">Performance ao Longo do Tempo</span>
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">Em breve</span>
            </div>
          </div>
        ) : (
          <dl className="divide-y divide-white/8 text-sm">
            {[["ID", c.fbId.replace(/^act_/, "")], ["Perfil de origem", c.bm || "Sem BM"], ["Status", (c.status && STATUS_CONTA[c.status]?.label) ?? c.status ?? "—"], ["Gasto total", formatMinor(c.spent, c.currency)], ["Saldo", formatMinor(c.balance, c.currency)], ["Moeda", c.currency ?? "—"], ["Fuso", c.fuso ?? c.timezone ?? "—"], ["Origem", OWNERSHIP_LABEL[c.ownership]], ["Última sincronização", quando(c.lastSyncAt)]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
        ))}
      </div>
    </Modal>
  );
}
