"use client";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { grantPermission, bmUsers, type AccessLevel, type AccountResult, type BmUser } from "./permission-actions";

const LEVELS: [AccessLevel, string][] = [
  ["admin", "Administrador (gerenciar, anunciar e analisar)"],
  ["anunciante", "Anunciante (anunciar e analisar)"],
  ["analista", "Analista (só ver desempenho)"],
];
const field = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30";

// Grant permission in bulk: picks a user from the selected accounts' BM and the level; the result comes account by account
export function GrantPermission({ ids, onClose }: { ids: string[] | null; onClose: () => void }) {
  const [users, setUsers] = useState<BmUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState("");
  const [level, setLevel] = useState<AccessLevel>("anunciante");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AccountResult[] | null>(null);

  useEffect(() => {
    if (!ids) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the dialog on each open
    setUsers(null); setError(null); setUser(""); setRes(null);
    void bmUsers(ids).then((r) => { if (!alive) return; if (r.ok) setUsers(r.users); else { setUsers([]); setError(r.error); } })
      .catch(() => { if (alive) { setUsers([]); setError("Falha ao consultar a Meta."); } });
    return () => { alive = false; };
  }, [ids]);

  async function grant() {
    if (!ids) return;
    if (res) return onClose();
    setBusy(true); setError(null);
    const r = await grantPermission({ accountIds: ids, user, level }).catch(() => ({ ok: false as const, error: "Falha ao falar com a Meta." }));
    setBusy(false);
    if (r.ok) setRes(r.results); else setError(r.error);
  }

  const ok = res?.filter((r) => r.ok).length ?? 0;
  return (
    <Modal open={!!ids} onClose={onClose} title="Liberar permissão em massa" className="max-w-xl" finishLabel={res ? "Fechar" : "Liberar"} onFinish={() => void grant()}
      finishDisabled={!res && (!user || !users?.length)} busy={busy} error={error}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Dá acesso às {ids?.length ?? 0} {ids?.length === 1 ? "conta marcada" : "contas marcadas"} a um usuário da BM delas, direto na Meta.</p>
        {users === null ? <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Consultando a Meta...</p> : res ? (
          <>
            <p className="text-sm">{ok} de {res.length} {res.length === 1 ? "conta liberada" : "contas liberadas"}.</p>
            <ul className="max-h-[45vh] divide-y divide-foreground/8 overflow-y-auto rounded-xl border border-foreground/8">
              {res.map((r) => (
                <li key={r.id} className="flex gap-3 p-3 text-sm">
                  {r.ok ? <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Liberada" /> : <XCircle className="size-5 shrink-0 text-destructive" aria-label="Falhou" />}
                  <div className="min-w-0"><p className="font-medium">{r.name}</p>{r.error && <p className="text-xs text-muted-foreground">{r.error}</p>}</div>
                </li>
              ))}
            </ul>
          </>
        ) : users.length > 0 && (
          <>
            <label className="block space-y-2 text-sm font-medium">Usuário da BM
              <Select aria-label="Usuário da BM" value={user} onChange={(e) => setUser(e.target.value)} className={field}>
                <option value="">Escolha o usuário...</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.detail}</option>)}
              </Select>
            </label>
            <label className="block space-y-2 text-sm font-medium">Nível de acesso
              <Select aria-label="Nível de acesso" value={level} onChange={(e) => setLevel(e.target.value as AccessLevel)} className={field}>
                {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}
