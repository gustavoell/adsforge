"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { IconDeviceDesktop, IconDeviceMobile } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/queue";
import { createClient } from "@/lib/supabase/browser";
import { parseDevice, missingMigration, type UserSession } from "./sessions";

const formatDate = (s: string) => new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// Active sessions: lists the person's own login sessions (functions from migration 0021) and ends one or all the others
export function SessionsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [sessions, setSessions] = useState<UserSession[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    const { data: rows, error } = await createClient().rpc("minhas_sessoes");
    if (error) { setSessions([]); return setLoadError(missingMigration(error) ? "Aplicar a migração 0021 para ver as sessões." : "Não foi possível carregar as sessões."); }
    setLoadError(null);
    setSessions(rows as UserSession[]);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches when the dialog opens
    if (open) { setSessions(null); void load(); }
  }, [open]);

  async function endSession(id: string) {
    setBusy(id);
    const { data: ok, error } = await createClient().rpc("encerrar_sessao", { p_id: id });
    setBusy(null);
    if (error || !ok) return toast.error(error && missingMigration(error) ? "Aplicar a migração 0021." : "Não foi possível encerrar a sessão.");
    toast.success("Sessão encerrada.");
    void load();
  }
  async function endOtherSessions() {
    setBusy("todas");
    const { error } = await createClient().auth.signOut({ scope: "others" });
    setBusy(null);
    if (error) return toast.error("Não foi possível encerrar as outras sessões. Tente novamente.");
    toast.success("Outras sessões encerradas com sucesso.");
    void load();
  }

  const otherCount = (sessions ?? []).filter((s) => !s.atual).length;
  return (
    <Modal bare open={open} onClose={onClose} title="Sessões Ativas" className="sm:max-w-lg" cancelLabel="Fechar" finishLabel="Encerrar todas as outras"
      finishVariant="destructive" finishDisabled={!otherCount || busy !== null} busy={busy === "todas"} onFinish={() => void endOtherSessions()} error={loadError}>
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">Dispositivos e navegadores conectados à sua conta. Encerrar uma sessão desconecta aquele aparelho na próxima renovação do login (em até 1 hora).</p>
      {sessions === null ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">Carregando...</p> : (
        <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-md border border-border">
          {sessions.map((s) => {
            const d = parseDevice(s.user_agent);
            const DeviceIcon = d.mobile ? IconDeviceMobile : IconDeviceDesktop;
            return (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                <DeviceIcon className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">{d.browser} no {d.os}{s.atual && <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">Esta sessão</span>}</p>
                  <p className="text-xs text-muted-foreground">{s.ip ?? "IP desconhecido"} · criada em {formatDate(s.criada_em)} · último uso {relativeTime(s.ultimo_uso)}</p>
                </div>
                {!s.atual && <Button variant="outline" className="h-8 px-3 text-xs" disabled={busy !== null} onClick={() => void endSession(s.id)}>{busy === s.id ? "Encerrando..." : "Encerrar"}</Button>}
              </li>
            );
          })}
          {!sessions.length && !loadError && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nenhuma sessão encontrada.</li>}
        </ul>
      )}
    </Modal>
  );
}
