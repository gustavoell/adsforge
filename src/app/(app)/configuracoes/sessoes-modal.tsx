"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { IconDeviceDesktop, IconDeviceMobile } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/fila";
import { createClient } from "@/lib/supabase/browser";
import { dispositivo, semMigracao, type Sessao } from "./sessoes";

const data = (s: string) => new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// Sessões Ativas: lista as sessões de login da própria pessoa (funções da migração 0021) e encerra uma ou todas as outras
export function SessoesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [lista, setLista] = useState<Sessao[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function carregar() {
    const { data: rows, error } = await createClient().rpc("minhas_sessoes");
    if (error) { setLista([]); return setErro(semMigracao(error) ? "Aplicar a migração 0021 para ver as sessões." : "Não foi possível carregar as sessões."); }
    setErro(null);
    setLista(rows as Sessao[]);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca ao abrir a janela
    if (open) { setLista(null); void carregar(); }
  }, [open]);

  async function encerrar(id: string) {
    setBusy(id);
    const { data: ok, error } = await createClient().rpc("encerrar_sessao", { p_id: id });
    setBusy(null);
    if (error || !ok) return toast.error(error && semMigracao(error) ? "Aplicar a migração 0021." : "Não foi possível encerrar a sessão.");
    toast.success("Sessão encerrada.");
    void carregar();
  }
  async function encerrarOutras() {
    setBusy("todas");
    const { error } = await createClient().auth.signOut({ scope: "others" });
    setBusy(null);
    if (error) return toast.error("Não foi possível encerrar as outras sessões. Tente novamente.");
    toast.success("Outras sessões encerradas com sucesso.");
    void carregar();
  }

  const outras = (lista ?? []).filter((s) => !s.atual).length;
  return (
    <Modal bare open={open} onClose={onClose} title="Sessões Ativas" className="sm:max-w-lg" cancelLabel="Fechar" finishLabel="Encerrar todas as outras"
      finishVariant="destructive" finishDisabled={!outras || busy !== null} busy={busy === "todas"} onFinish={() => void encerrarOutras()} error={erro}>
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">Dispositivos e navegadores conectados à sua conta. Encerrar uma sessão desconecta aquele aparelho na próxima renovação do login (em até 1 hora).</p>
      {lista === null ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">Carregando...</p> : (
        <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-md border border-border">
          {lista.map((s) => {
            const d = dispositivo(s.user_agent);
            const Icone = d.celular ? IconDeviceMobile : IconDeviceDesktop;
            return (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                <Icone className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">{d.navegador} no {d.sistema}{s.atual && <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">Esta sessão</span>}</p>
                  <p className="text-xs text-muted-foreground">{s.ip ?? "IP desconhecido"} · criada em {data(s.criada_em)} · último uso {relativeTime(s.ultimo_uso)}</p>
                </div>
                {!s.atual && <Button variant="outline" className="h-8 px-3 text-xs" disabled={busy !== null} onClick={() => void encerrar(s.id)}>{busy === s.id ? "Encerrando..." : "Encerrar"}</Button>}
              </li>
            );
          })}
          {!lista.length && !erro && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nenhuma sessão encontrada.</li>}
        </ul>
      )}
    </Modal>
  );
}
