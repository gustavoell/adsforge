"use client";
import { ChevronDown, Circle, RefreshCw, Search, User, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { sincronizarTodas } from "@/app/(app)/contas/actions";
import { DataTable, type Column } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/app/select";

export type PaginaRow = {
  id: string; fbId: string; name: string; picture: string | null; canAdvertise: boolean; ig: string | null;
  connectionId: string; connection: string; access: "BM" | "Perfil";
};

const pill = (tone: string, text: string) => <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{text}</span>;

function SelectBtn({ label, w, icon, value, onChange, children }: { label: string; w: string; icon: ReactNode; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className={`relative ${w}`}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40">{children}</Select>
    </label>
  );
}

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
        // 296px da referência; em 1366 com o menu aberto encolhe (as outras colunas somam ~1100px) para a Origem caber sem rolar
        <div className="flex w-[clamp(220px,calc(100vw-1100px),296px)] items-center gap-3 py-1.5">
          {r.picture
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={r.picture} alt="" loading="lazy" className="size-9 shrink-0 rounded-full object-cover" />
            : <span className="bg-brand flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white">{r.name.slice(0, 1).toUpperCase()}</span>}
          <div className="min-w-0"><div className="truncate font-semibold">{r.name}</div><div className="text-[11px] text-muted-foreground">ID: {r.fbId}</div></div>
        </div>
      ),
    },
    {
      id: "status", header: "Status", sortable: true, sortValue: (r) => Number(r.canAdvertise),
      cell: (r) => r.canAdvertise ? pill("bg-emerald-500/15 text-emerald-400", "• Apta para anunciar") : pill("bg-muted text-muted-foreground", "• Sem acesso a anúncios"),
    },
    { id: "ig", header: "Instagram", sortable: true, sortValue: (r) => r.ig, cell: (r) => r.ig ?? <span className="text-muted-foreground">Não ligado</span> },
    { id: "acesso", header: "Tipo de Acesso", sortable: true, sortValue: (r) => r.access, cell: (r) => pill(r.access === "Perfil" ? "bg-violet-500/15 text-violet-400" : "bg-primary/15 text-primary", r.access) },
    {
      id: "conexao", header: "Origem / Acesso", sortable: true, sortValue: (r) => r.connection,
      cell: (r) => <span className="inline-flex items-center gap-2"><User className="size-4 text-muted-foreground" />{r.connection}</span>,
    },
    { id: "origem", header: "Origem", cell: () => pill("bg-secondary", "API") },
  ];

  return (
    <div>
      <section className="rounded-2xl border border-border bg-card p-6">
        <h1 className="sr-only">Páginas</h1>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] text-muted-foreground">{rows.length} {rows.length === 1 ? "página" : "páginas"}</p>
          {dono && (
            <Button
              variant="outline" className="w-[135px]" disabled={syncing}
              onClick={() => start(async () => { setMsg(null); const r = await sincronizarTodas(); setMsg({ ok: r.ok, text: r.ok ? r.msg : r.error }); router.refresh(); })}
            ><RefreshCw className={syncing ? "animate-spin" : ""} /> Buscar via API</Button>
          )}
        </div>
        <div role="tablist" className="mt-5">
          <button type="button" role="tab" aria-selected className="h-8 w-[139px] rounded-[8px] bg-primary text-[14px] font-medium text-primary-foreground">Todas as páginas</button>
        </div>
        <div className="mt-4 space-y-4">
          {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-500/10 text-emerald-400" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <SelectBtn label="Status" w="w-[180px]" icon={<Circle className="size-4" />} value={status} onChange={setStatus}>
              <option value="">Todos os status</option>
              <option value="sim">Aptas para anunciar</option>
              <option value="nao">Sem acesso a anúncios</option>
            </SelectBtn>
            <SelectBtn label="Origem" w="w-[200px]" icon={<Users className="size-4" />} value={origem} onChange={setOrigem}>
              <option value="">Todas as origens</option>
              {conexoes.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
            </SelectBtn>
            <label className="relative ml-auto w-[250px] max-w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <input
                type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar página..." aria-label="Buscar página"
                className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none transition-colors placeholder:text-subtle-foreground hover:border-white/15 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
            </label>
          </div>
          <DataTable id="paginas" columns={colunas} rows={shown} rowKey={(r) => r.id} selectable empty="Nenhuma página encontrada." />
        </div>
      </section>
    </div>
  );
}
