"use client";
import { ChevronRight, Radar, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { cn } from "@/lib/utils";

export type PixelRow = { key: string; id: string; name: string; account: string; accountId: string };
type Pixel = { id: string; name: string; contas: { name: string; id: string }[] };

// um pixel pode estar em várias contas: a lista agrupa por pixel e mostra "onde está"
export function PixelsView({ rows }: { rows: PixelRow[] }) {
  const [q, setQ] = useState("");
  const [conta, setConta] = useState("");
  const [ordem, setOrdem] = useState<"nome" | "contas">("nome");
  const [aberto, setAberto] = useState<string | null>(null);
  const contas = useMemo(() => [...new Set(rows.map((r) => r.account))].sort(), [rows]);
  const pixels = useMemo(() => {
    const m = new Map<string, Pixel>();
    for (const r of rows) {
      const p = m.get(r.id) ?? { id: r.id, name: r.name, contas: [] };
      p.contas.push({ name: r.account, id: r.accountId });
      m.set(r.id, p);
    }
    const t = q.trim().toLowerCase();
    return [...m.values()]
      .filter((p) => (!conta || p.contas.some((c) => c.name === conta)) && (!t || p.name.toLowerCase().includes(t) || p.id.includes(t) || p.contas.some((c) => c.name.toLowerCase().includes(t))))
      .sort((a, b) => (ordem === "nome" ? a.name.localeCompare(b.name) : b.contas.length - a.contas.length));
  }, [rows, q, conta, ordem]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex gap-1 rounded-[10px] bg-muted p-[3px]">
          <span className="flex h-[29px] items-center rounded-[8px] bg-secondary px-3 text-[14px] font-medium">Pixels <span className="ml-1.5 text-[11px] text-muted-foreground tabular-nums">{new Set(rows.map((r) => r.id)).size}</span></span>
          <span className="flex h-[29px] items-center px-3 text-[14px] text-muted-foreground">Contas <span className="ml-1.5 text-[11px] tabular-nums">{contas.length}</span></span>
        </div>
        <label className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pixel, ID ou conta" aria-label="Buscar pixel" className={cn(selectClass, "w-full pl-9")} />
        </label>
        <select aria-label="Conta" className={selectClass} value={conta} onChange={(e) => setConta(e.target.value)}>
          <option value="">Todas as contas</option>
          {contas.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Ordem" className={selectClass} value={ordem} onChange={(e) => setOrdem(e.target.value as "nome" | "contas")}>
          <option value="nome">Ordem: nome</option>
          <option value="contas">Ordem: mais contas</option>
        </select>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <h1 className="sr-only">Pixels</h1>
        <div className="grid grid-cols-[minmax(0,1fr)_200px] border-b border-border px-5 py-2.5 text-[12px] font-medium text-muted-foreground">
          <span>Pixel</span><span>Onde está</span>
        </div>
        {pixels.map((p) => (
          <div key={p.id} className="border-b border-border last:border-0">
            <button type="button" aria-expanded={aberto === p.id} onClick={() => setAberto(aberto === p.id ? null : p.id)} className="grid w-full grid-cols-[minmax(0,1fr)_200px] items-center px-5 py-3 text-left transition-colors hover:bg-secondary">
              <span className="flex min-w-0 items-center gap-2">
                <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", aberto === p.id && "rotate-90")} />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold">{p.name}</span>
                  <span className="block font-mono text-[11px] text-subtle-foreground">ID {p.id}</span>
                </span>
              </span>
              <span className="text-[13px] text-muted-foreground">{p.contas.length} {p.contas.length === 1 ? "conta" : "contas"}</span>
            </button>
            {aberto === p.id && (
              <ul className="animate-in fade-in-0 slide-in-from-top-1 space-y-1 bg-background/50 px-11 py-3 duration-150">
                {p.contas.map((c) => (
                  <li key={c.id} className="flex items-center justify-between text-[13px]"><span>{c.name}</span><span className="font-mono text-[11px] text-subtle-foreground">act_{c.id}</span></li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {!pixels.length && (
          <div className="p-6">
            <EmptyState icon={Radar} title={rows.length ? "Nada encontrado" : "Nenhum pixel ainda"} text={rows.length ? "Ajuste a busca ou os filtros." : "Os pixels aparecem aqui depois de sincronizar as conexões."} />
          </div>
        )}
      </section>
    </div>
  );
}
