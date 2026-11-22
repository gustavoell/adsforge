"use client";
import { FileText, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { sincronizarTodas } from "@/app/(app)/contas/actions";
import { DataTable, type Column } from "@/components/app/data-table";
import { FilterBar, selectClass } from "@/components/app/filter-bar";
import { PageCard } from "@/components/app/page-card";
import { Button } from "@/components/ui/button";

export type PaginaRow = {
  id: string; fbId: string; name: string; picture: string | null; canAdvertise: boolean; ig: string | null;
  connectionId: string; connection: string; access: "BM" | "Perfil";
};

const pill = (ok: boolean, yes: string, no: string) => (
  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ok ? "bg-emerald-500/15 text-emerald-400" : "bg-muted text-muted-foreground"}`}>{ok ? yes : no}</span>
);

export function PaginasView({ rows, dono }: { rows: PaginaRow[]; dono: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [origem, setOrigem] = useState("");
  const [syncing, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const conexoes = useMemo(() => [...new Map(rows.map((r) => [r.connectionId, r.connection]))], [rows]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) =>
      (!t || `${r.name} ${r.fbId}`.toLowerCase().includes(t)) &&
      (!status || (status === "sim") === r.canAdvertise) && (!origem || r.connectionId === origem));
  }, [rows, q, status, origem]);

  const colunas: Column<PaginaRow>[] = [
    {
      id: "pagina", header: "Página", sortable: true, sortValue: (r) => r.name,
      cell: (r) => (
        <div className="flex min-w-48 items-center gap-3">
          {r.picture
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={r.picture} alt="" loading="lazy" className="size-9 shrink-0 rounded-full object-cover" />
            : <span className="bg-brand flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white">{r.name.slice(0, 1).toUpperCase()}</span>}
          <div><div className="font-medium">{r.name}</div><div className="font-mono text-xs text-muted-foreground">{r.fbId}</div></div>
        </div>
      ),
    },
    { id: "anunciar", header: "Pode anunciar", sortable: true, sortValue: (r) => Number(r.canAdvertise), cell: (r) => pill(r.canAdvertise, "Sim", "Não") },
    { id: "ig", header: "Instagram ligado", sortable: true, sortValue: (r) => r.ig, cell: (r) => r.ig ?? "Não" },
    { id: "conexao", header: "Conexão", sortable: true, sortValue: (r) => r.connection, cell: (r) => r.connection },
    { id: "acesso", header: "Tipo de acesso", sortable: true, sortValue: (r) => r.access, cell: (r) => r.access },
  ];

  return (
    <div className="max-w-6xl space-y-4">
      <PageCard
        icon={FileText} title="Páginas" subtitle={`${rows.length} ${rows.length === 1 ? "página" : "páginas"}`}
        actions={dono && (
          <Button
            variant="outline" disabled={syncing}
            onClick={() => start(async () => { setMsg(null); const r = await sincronizarTodas(); setMsg({ ok: r.ok, text: r.ok ? r.msg : r.error }); router.refresh(); })}
          ><RefreshCw className={syncing ? "animate-spin" : ""} /> Sincronizar</Button>
        )}
      >
        <div className="space-y-4">
          {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-500/10 text-emerald-400" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}
          <FilterBar value={q} onChange={setQ} placeholder="Buscar por nome ou ID">
            <select aria-label="Status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todas</option>
              <option value="sim">Pode anunciar</option>
              <option value="nao">Não pode anunciar</option>
            </select>
            <select aria-label="Origem" className={selectClass} value={origem} onChange={(e) => setOrigem(e.target.value)}>
              <option value="">Todas as conexões</option>
              {conexoes.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
            </select>
          </FilterBar>
          <DataTable id="paginas" columns={colunas} rows={shown} rowKey={(r) => r.id} empty="Nenhuma página encontrada." />
        </div>
      </PageCard>
    </div>
  );
}
