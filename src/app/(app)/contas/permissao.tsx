"use client";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { liberarPermissao, usuariosDaBM, type Nivel, type ResultadoConta, type UsuarioBM } from "./permissao-actions";

const NIVEIS: [Nivel, string][] = [
  ["admin", "Administrador (gerenciar, anunciar e analisar)"],
  ["anunciante", "Anunciante (anunciar e analisar)"],
  ["analista", "Analista (só ver desempenho)"],
];
const campo = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30";

// Liberar permissão em massa: escolhe um usuário da BM das contas marcadas e o nível; o resultado sai conta a conta
export function LiberarPermissao({ ids, onClose }: { ids: string[] | null; onClose: () => void }) {
  const [usuarios, setUsuarios] = useState<UsuarioBM[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [user, setUser] = useState("");
  const [nivel, setNivel] = useState<Nivel>("anunciante");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ResultadoConta[] | null>(null);

  useEffect(() => {
    if (!ids) return;
    let vivo = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- zera a janela a cada abertura
    setUsuarios(null); setErro(null); setUser(""); setRes(null);
    void usuariosDaBM(ids).then((r) => { if (!vivo) return; if (r.ok) setUsuarios(r.usuarios); else { setUsuarios([]); setErro(r.error); } })
      .catch(() => { if (vivo) { setUsuarios([]); setErro("Falha ao consultar a Meta."); } });
    return () => { vivo = false; };
  }, [ids]);

  async function liberar() {
    if (!ids) return;
    if (res) return onClose();
    setBusy(true); setErro(null);
    const r = await liberarPermissao({ accountIds: ids, user, nivel }).catch(() => ({ ok: false as const, error: "Falha ao falar com a Meta." }));
    setBusy(false);
    if (r.ok) setRes(r.resultados); else setErro(r.error);
  }

  const ok = res?.filter((r) => r.ok).length ?? 0;
  return (
    <Modal open={!!ids} onClose={onClose} title="Liberar permissão em massa" className="max-w-xl" finishLabel={res ? "Fechar" : "Liberar"} onFinish={() => void liberar()}
      finishDisabled={!res && (!user || !usuarios?.length)} busy={busy} error={erro}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Dá acesso às {ids?.length ?? 0} {ids?.length === 1 ? "conta marcada" : "contas marcadas"} a um usuário da BM delas, direto na Meta.</p>
        {usuarios === null ? <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Consultando a Meta...</p> : res ? (
          <>
            <p className="text-sm">{ok} de {res.length} {res.length === 1 ? "conta liberada" : "contas liberadas"}.</p>
            <ul className="max-h-[45vh] divide-y divide-foreground/8 overflow-y-auto rounded-xl border border-foreground/8">
              {res.map((r) => (
                <li key={r.id} className="flex gap-3 p-3 text-sm">
                  {r.ok ? <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Liberada" /> : <XCircle className="size-5 shrink-0 text-destructive" aria-label="Falhou" />}
                  <div className="min-w-0"><p className="font-medium">{r.nome}</p>{r.erro && <p className="text-xs text-muted-foreground">{r.erro}</p>}</div>
                </li>
              ))}
            </ul>
          </>
        ) : usuarios.length > 0 && (
          <>
            <label className="block space-y-2 text-sm font-medium">Usuário da BM
              <Select aria-label="Usuário da BM" value={user} onChange={(e) => setUser(e.target.value)} className={campo}>
                <option value="">Escolha o usuário...</option>
                {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome} · {u.detalhe}</option>)}
              </Select>
            </label>
            <label className="block space-y-2 text-sm font-medium">Nível de acesso
              <Select aria-label="Nível de acesso" value={nivel} onChange={(e) => setNivel(e.target.value as Nivel)} className={campo}>
                {NIVEIS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}
