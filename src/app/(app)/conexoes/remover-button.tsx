"use client";
import { useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { removerConexao } from "./actions";
import type { ConexaoRow } from "./conexoes-view";

// janela própria com o impacto antes de excluir (no lugar do confirm nativo)
export function ExcluirModal({ c, onClose }: { c: ConexaoRow | null; onClose: () => void }) {
  const [busy, start] = useTransition();
  return (
    <Modal
      open={!!c} onClose={onClose} title="Excluir perfil" className="max-w-md" bare finishLabel={busy ? "Excluindo..." : "Excluir perfil"} busy={busy}
      onFinish={() => start(async () => { const fd = new FormData(); fd.set("id", c!.id); await removerConexao(fd); onClose(); })}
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
