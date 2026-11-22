"use client";
import { CheckCircle2, Clock, Download, ListChecks, Loader2, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ActionButton } from "@/components/action-button";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { FilterBar, selectClass } from "@/components/app/filter-bar";
import { KpiCard } from "@/components/app/kpi-card";
import { PageCard } from "@/components/app/page-card";
import { Button } from "@/components/ui/button";
import { JOB_LABEL } from "@/lib/bulk/queue";
import { toCsv } from "@/lib/csv";
import { exportRows, inTab, ITEM_LABEL, LEVEL_LABEL, TABS, type TabId } from "@/lib/fila";
import { backToDraft, cancelJob, itensParaExportar, retryFailed, reutilizarConfig } from "./actions";

export type FilaJob = {
  id: string; name: string; status: string; total: number; done: number; failed: number; createdAt: string; stuck: boolean;
  accounts: string; mine: boolean;
};
export type FilaItem = { id: string; level: string; name: string; status: string; error: string | null; account: string };

const tone = (s: string) => (s === "failed" ? "bg-destructive/15 text-destructive" : s === "done" ? "bg-emerald-500/15 text-emerald-400" : s === "canceled" ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary");
const Badge = ({ s, children }: { s: string; children: React.ReactNode }) => <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone(s)}`}>{children}</span>;

export function FilaView({ jobs, openId, items, canWrite, kpis }: {
  jobs: FilaJob[]; openId: string | null; items: FilaItem[]; canWrite: boolean; kpis: { queued: number; running: number; done: number; failed: number };
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("todos");
  const [q, setQ] = useState("");
  const [ordem, setOrdem] = useState<"novos" | "antigos">("novos");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = jobs.filter((j) => inTab(j.status, tab) && (!t || `${j.name} ${j.accounts}`.toLowerCase().includes(t)));
    return ordem === "novos" ? l : [...l].reverse(); // vem do servidor do mais novo para o mais antigo
  }, [jobs, tab, q, ordem]);
  const tabs = TABS.map((t) => ({ id: t.id, label: t.label, count: jobs.filter((j) => inTab(j.status, t.id)).length }));
  const open = jobs.find((j) => j.id === openId);

  const exportar = () => start(async () => {
    setMsg(null);
    const r = await itensParaExportar(shown.filter((j) => j.status !== "draft").map((j) => j.id));
    if (!r.ok) return setMsg(r.error);
    if (!r.items.length) return setMsg("Os lotes exibidos não têm itens para exportar.");
    const url = URL.createObjectURL(new Blob([toCsv(exportRows(r.items))], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `fila-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  });

  const reutilizar = (id: string) => start(async () => {
    setMsg(null);
    const r = await reutilizarConfig(id);
    if (r.ok) router.push(`/criar-campanha?rascunho=${r.id}`); else setMsg(r.error);
  });

  const colunas: Column<FilaItem>[] = [
    { id: "nivel", header: "Nível", sortable: true, sortValue: (i) => LEVEL_LABEL[i.level as keyof typeof LEVEL_LABEL], cell: (i) => LEVEL_LABEL[i.level as keyof typeof LEVEL_LABEL] ?? i.level },
    { id: "nome", header: "Nome", sortable: true, sortValue: (i) => i.name, cell: (i) => i.name },
    { id: "conta", header: "Conta", sortable: true, sortValue: (i) => i.account, cell: (i) => i.account },
    { id: "status", header: "Status", sortable: true, sortValue: (i) => i.status, cell: (i) => <Badge s={i.status}>{ITEM_LABEL[i.status as keyof typeof ITEM_LABEL] ?? i.status}</Badge> },
    { id: "erro", header: "Erro", cell: (i) => <span className="text-destructive">{i.error ?? ""}</span> },
  ];

  return (
    <div className="max-w-6xl space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Na fila" value={kpis.queued} icon={Clock} />
        <KpiCard label="Processando" value={kpis.running} icon={Loader2} />
        <KpiCard label="Criados" value={kpis.done} icon={CheckCircle2} />
        <KpiCard label="Com falha" value={kpis.failed} icon={XCircle} />
      </div>

      <PageCard
        icon={ListChecks} title="Fila" subtitle={`${jobs.length} ${jobs.length === 1 ? "lote" : "lotes"}`}
        tabs={tabs} tab={tab} onTab={(t) => setTab(t as TabId)}
        actions={<Button variant="outline" disabled={busy || !shown.some((j) => j.status !== "draft")} onClick={exportar}><Download /> Exportar CSV</Button>}
      >
        <div className="space-y-4">
          {msg && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{msg}</p>}
          <FilterBar value={q} onChange={setQ} placeholder="Buscar por nome do lote ou conta">
            <select aria-label="Ordenar" className={selectClass} value={ordem} onChange={(e) => setOrdem(e.target.value as "novos" | "antigos")}>
              <option value="novos">Mais recentes</option>
              <option value="antigos">Mais antigos</option>
            </select>
          </FilterBar>

          {!shown.length ? (
            <EmptyState icon={ListChecks} title="Nenhum lote por aqui" text={jobs.length ? "Ajuste a aba ou a busca." : "Os lotes criados em Criar campanha aparecem aqui."} />
          ) : (
            <ul className="space-y-2">
              {shown.map((j) => {
                const pct = j.total ? Math.min(100, Math.round(((j.done + j.failed) / j.total) * 100)) : 0;
                const w = canWrite && j.mine;
                return (
                  <li key={j.id} className={`space-y-2 rounded-xl border bg-background/40 p-4 ${j.id === openId ? "border-primary/60" : "border-white/8"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {j.status === "draft" ? <span className="font-medium">{j.name}</span> : <Link href={`/fila?job=${j.id}`} className="font-medium hover:underline">{j.name}</Link>}
                      <Badge s={j.status}>{JOB_LABEL[j.status] ?? j.status}</Badge>
                    </div>
                    {j.status !== "draft" && (
                      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                      <span>{j.status === "draft" ? "" : `${j.done} de ${j.total} criados${j.failed ? ` · ${j.failed} com falha` : ""} · `}{new Date(j.createdAt).toLocaleString("pt-BR")}</span>
                      {w && j.status === "draft" && <Link href={`/criar-campanha?rascunho=${j.id}`} className="text-primary underline-offset-4 hover:underline">Continuar</Link>}
                      {w && ["done", "partial", "failed"].includes(j.status) && j.failed > 0 && <ActionButton run={retryFailed.bind(null, j.id)}>Tentar de novo os que falharam</ActionButton>}
                      {w && ["queued", "running"].includes(j.status) && <ActionButton variant="destructive" confirmText="Cancelar este lote? Os itens pendentes não serão criados." run={cancelJob.bind(null, j.id)}>Cancelar</ActionButton>}
                      {w && j.stuck && <ActionButton run={backToDraft.bind(null, j.id)} confirmText="Apagar os itens deste lote e voltar a rascunho?">Voltar a rascunho</ActionButton>}
                      {w && <Button variant="outline" size="sm" disabled={busy} onClick={() => reutilizar(j.id)}>Reutilizar configuração</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PageCard>

      {open && (
        <PageCard icon={ListChecks} title={`Itens de “${open.name}”`} subtitle={`${items.length} ${items.length === 1 ? "item" : "itens"}`}>
          <DataTable id="fila-itens" columns={colunas} rows={items} rowKey={(i) => i.id} empty="Este lote não tem itens." />
        </PageCard>
      )}
    </div>
  );
}
