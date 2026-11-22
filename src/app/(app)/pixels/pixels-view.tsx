"use client";
import { Radar } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { FilterBar, selectClass } from "@/components/app/filter-bar";
import { PageCard } from "@/components/app/page-card";

export type PixelRow = { key: string; id: string; name: string; account: string; accountId: string };

const COLS: Column<PixelRow>[] = [
  { id: "name", header: "Pixel", sortable: true, cell: (r) => <div><div className="font-medium">{r.name}</div><div className="font-mono text-[10px] text-subtle-foreground">ID {r.id}</div></div> },
  { id: "account", header: "Conta de anúncio", sortable: true, cell: (r) => <div><div>{r.account}</div><div className="font-mono text-[10px] text-subtle-foreground">ID {r.accountId}</div></div> },
];

export function PixelsView({ rows }: { rows: PixelRow[] }) {
  const [q, setQ] = useState("");
  const [conta, setConta] = useState("");
  const contas = useMemo(() => [...new Set(rows.map((r) => r.account))].sort(), [rows]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => (!conta || r.account === conta) && (!t || r.name.toLowerCase().includes(t) || r.id.includes(t)));
  }, [rows, q, conta]);
  return (
    <div className="space-y-4">
      <PageCard icon={Radar} title="Pixels" subtitle={`${rows.length} pixels em ${contas.length} contas`}>
        {rows.length === 0 ? (
          <EmptyState icon={Radar} title="Nenhum pixel ainda" text="Os pixels aparecem aqui depois de sincronizar as conexões." />
        ) : (
          <div className="space-y-3">
            <FilterBar value={q} onChange={setQ} placeholder="Buscar por nome ou ID do pixel">
              <select aria-label="Conta" className={selectClass} value={conta} onChange={(e) => setConta(e.target.value)}>
                <option value="">Todas as contas</option>
                {contas.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FilterBar>
            <DataTable id="pixels" columns={COLS} rows={shown} rowKey={(r) => r.key} />
          </div>
        )}
      </PageCard>
    </div>
  );
}
