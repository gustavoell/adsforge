"use client";
import { useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { removeConnection } from "./actions";
import type { ConnectionRow } from "./connections-view";

// dedicated dialog showing the impact before deleting (instead of the native confirm)
export function DeleteModal({ c, onClose }: { c: ConnectionRow | null; onClose: () => void }) {
  const [busy, start] = useTransition();
  return (
    <Modal
      open={!!c} onClose={onClose} title="Excluir perfil" className="max-w-md" bare finishLabel={busy ? "Excluindo..." : "Excluir perfil"} busy={busy}
      onFinish={() => start(async () => { const fd = new FormData(); fd.set("id", c!.id); await removeConnection(fd); onClose(); })}
    >
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>Excluir <b className="text-foreground">{c?.name}</b> do AdsForge?</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{c?.accounts ?? 0} {c?.accounts === 1 ? "conta de anúncio fica salva" : "contas de anúncio ficam salvas"} com o histórico, mas sem conexão: itens pendentes da fila para {c?.accounts === 1 ? "ela" : "elas"} vão falhar.</li>
          <li>{c?.pages ?? 0} {c?.pages === 1 ? "página deste perfil sai" : "páginas deste perfil saem"} do AdsForge.</li>
          <li>Nada é apagado no Facebook.</li>
        </ul>
      </div>
    </Modal>
  );
}
