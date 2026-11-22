"use client";
import { useState, useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { OWNERSHIP_LABEL } from "@/lib/contas";
import { formatMinor } from "@/lib/naming";
import { cn } from "@/lib/utils";
import { editarConta } from "./actions";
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
  const c = conta;
  const box = (label: string, value: string) => (
    <div className="rounded-xl border border-white/8 bg-muted/30 p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-lg font-semibold">{value}</div></div>
  );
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
          <div className="grid grid-cols-2 gap-3">
            {box("Gasto total", formatMinor(c.spent, c.currency))}{box("Saldo", formatMinor(c.balance, c.currency))}
            {box("Moeda", c.currency ?? "—")}{box("Fuso", c.timezone ?? "—")}
          </div>
        ) : (
          <dl className="divide-y divide-white/8 text-sm">
            {[["ID", c.fbId], ["Perfil de origem", c.bm || "Sem BM"], ["Status", c.status ?? "—"], ["Origem", OWNERSHIP_LABEL[c.ownership]], ["Última sincronização", quando(c.lastSyncAt)]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
        ))}
      </div>
    </Modal>
  );
}
