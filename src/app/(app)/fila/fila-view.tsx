"use client";
import { Check, ChevronDown, Clock, Copy, Download, ExternalLink, ListChecks, Play, RefreshCw, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ActionButton } from "@/components/action-button";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { FilterBar, selectClass } from "@/components/app/filter-bar";
import { PageCard } from "@/components/app/page-card";
import { Button } from "@/components/ui/button";
import { canTrash, ERROR_KIND_LABEL, JOB_LABEL } from "@/lib/bulk/queue";
import { toCsv } from "@/lib/csv";
import { accentOf, BID_LABEL, CONN_KIND_LABEL, exportRows, formatDuration, inTab, ITEM_LABEL, LEVEL_LABEL, progressSegments, relativeTime, TABS, type TabId, type summarizeItems } from "@/lib/fila";
import { backToDraft, cancelJob, itensParaExportar, moverParaLixeira, restaurarLote, retryFailed, reutilizarConfig } from "./actions";

export type FilaJob = {
  id: string; name: string; status: string; total: number; done: number; failed: number; createdAt: string; stuck: boolean;
  accounts: string; accountIds: string[]; mine: boolean; deleted: boolean; existing: boolean; bid: string | null;
  connectionIds: string[]; connectionName: string | null; connectionKind: string | null;
  levels: ReturnType<typeof summarizeItems>["levels"]; kinds: string[]; durationMs: number | null;
};
export type FilaItem = { id: string; level: string; name: string; status: string; error: string | null; errorKind: string | null; account: string };

const tone = (s: string) => (s === "failed" ? "bg-destructive/15 text-destructive" : s === "done" ? "bg-emerald-500/15 text-emerald-400" : s === "partial" ? "bg-amber-500/15 text-amber-400" : s === "canceled" || s === "draft" ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary");
const Badge = ({ s, children }: { s: string; children: React.ReactNode }) => <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone(s)}`}>{children}</span>;
const Chip = ({ children }: { children: React.ReactNode }) => <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">{children}</span>;
const Sr = ({ children }: { children: React.ReactNode }) => <span className="sr-only">{children}</span>;

const STATS = [
  { key: "queued", label: "Na fila", icon: Clock, box: "bg-amber-500/15 text-amber-400", num: "" },
  { key: "running", label: "Processando", icon: Play, box: "bg-blue-500/15 text-blue-400", num: "" },
  { key: "done", label: "Criados", icon: Check, box: "bg-emerald-500/15 text-emerald-400", num: "text-emerald-400" },
  { key: "failed", label: "Com falha", icon: X, box: "bg-red-500/15 text-red-400", num: "text-red-400" },
] as const;

export function FilaView({ jobs, openId, items, canWrite, kpis, connections }: {
  jobs: FilaJob[]; openId: string | null; items: FilaItem[]; canWrite: boolean; kpis: { queued: number; running: number; done: number; failed: number };
  connections: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("todos");
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState("");
  const [lance, setLance] = useState("");
  const [erro, setErro] = useState("");
  const [conexao, setConexao] = useState("");
  const [ordem, setOrdem] = useState<"novos" | "antigos">("novos");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = jobs.filter((j) => inTab(j.status, tab, j.deleted)
      && (!t || `${j.name} ${j.accounts} ${j.id}`.toLowerCase().includes(t))
      && (!tipo || (tipo === "existente") === j.existing)
      && (!lance || j.bid === lance)
      && (!erro || j.kinds.includes(erro))
      && (!conexao || j.connectionIds.includes(conexao)));
    return ordem === "novos" ? l : [...l].reverse(); // vem do servidor do mais novo para o mais antigo
  }, [jobs, tab, q, tipo, lance, erro, conexao, ordem]);
  const tabs = TABS.map((t) => ({ id: t.id, label: t.label, count: jobs.filter((j) => inTab(j.status, t.id, j.deleted)).length }));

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
    { id: "erro", header: "Erro", cell: (i) => <span className="text-destructive">{i.error ?? ""}{i.errorKind ? ` (${ERROR_KIND_LABEL[i.errorKind] ?? i.errorKind})` : ""}</span> },
  ];

  const lances = [...new Set(jobs.map((j) => j.bid).filter((b): b is string => !!b))];
  const now = Date.now();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 divide-border rounded-[14px] border border-border bg-card lg:grid-cols-4 lg:divide-x">
        {STATS.map((s) => (
          <div key={s.key} className="flex items-center gap-3 px-5 py-4">
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] ${s.box}`}><s.icon className="size-[18px]" /></span>
            <div>
              <div className={`text-2xl leading-7 font-bold tabular-nums ${s.num}`}>{kpis[s.key]}</div>
              <div className="text-[12px] text-subtle-foreground">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <PageCard icon={ListChecks} title="Fila" subtitle={`${jobs.filter((j) => !j.deleted).length} lotes`}>
        <div className="space-y-4">
          <div role="tablist" className="flex flex-wrap gap-1.5">
            {tabs.map((t) => (
              <button
                key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium transition-colors ${tab === t.id ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
              >
                {t.label}<span className="text-[11px] tabular-nums opacity-70">{t.count}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-subtle-foreground">({shown.length} {shown.length === 1 ? "registro" : "registros"})</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" disabled={busy || !shown.some((j) => j.status !== "draft")} onClick={exportar}><Download /> Exportar CSV</Button>
              <Button variant="outline" size="icon" title="Atualizar" onClick={() => start(() => router.refresh())}><RefreshCw className={busy ? "animate-spin" : ""} /><Sr>Atualizar</Sr></Button>
            </div>
          </div>

          {msg && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{msg}</p>}
          <FilterBar value={q} onChange={setQ} placeholder="Buscar por nome do lote, conta ou id">
            <select aria-label="Tipo" className={selectClass} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Tipo: todos</option><option value="novo">Novo lote</option><option value="existente">Campanha existente</option>
            </select>
            <select aria-label="Lance" className={selectClass} value={lance} onChange={(e) => setLance(e.target.value)}>
              <option value="">Lance: todos</option>{lances.map((b) => <option key={b} value={b}>{BID_LABEL[b] ?? b}</option>)}
            </select>
            <select aria-label="Classe de erro" className={selectClass} value={erro} onChange={(e) => setErro(e.target.value)}>
              <option value="">Classe de erro: todas</option>{Object.entries(ERROR_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <select aria-label="Conexão" className={selectClass} value={conexao} onChange={(e) => setConexao(e.target.value)}>
              <option value="">Conexão: todas</option>{connections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select aria-label="Ordenar" className={`${selectClass} ml-auto`} value={ordem} onChange={(e) => setOrdem(e.target.value as "novos" | "antigos")}>
              <option value="novos">Mais recentes</option>
              <option value="antigos">Mais antigos</option>
            </select>
          </FilterBar>

          {!shown.length ? (
            <EmptyState icon={ListChecks} title="Nenhum lote por aqui" text={jobs.length ? "Ajuste a aba, a busca ou os filtros." : "Os lotes criados em Criar campanha aparecem aqui."} />
          ) : (
            <ul className="space-y-3">
              {shown.map((j) => {
                const seg = progressSegments(j.done, j.failed, j.total);
                const w = canWrite && j.mine;
                const isOpen = j.id === openId;
                const L = j.levels;
                return (
                  <li key={j.id} className={`rounded-xl border border-l-4 bg-background/40 p-4 ${accentOf(j.status)} ${isOpen ? "border-primary/60" : "border-white/8"}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge s={j.status}>{JOB_LABEL[j.status] ?? j.status}</Badge>
                          {j.connectionName && <span className="text-[12px] text-muted-foreground">{j.connectionName}</span>}
                          {j.connectionKind && <Chip>{CONN_KIND_LABEL[j.connectionKind] ?? j.connectionKind}</Chip>}
                        </div>
                        <h3 className="break-words font-semibold">{j.name}</h3>
                        {j.status !== "draft" && (
                          <>
                            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                              <span>{j.done + j.failed}/{j.total} itens</span>
                              <span className="text-emerald-400">✓ {j.done} sucesso</span>
                              {j.failed > 0 && <span className="text-red-400">✕ {j.failed} falha</span>}
                              <Chip>{j.accountIds.length} {j.accountIds.length === 1 ? "conta" : "contas"}</Chip>
                              <Chip>{L.campaign.done}/{L.campaign.total} campanhas</Chip>
                              <Chip>{L.adset.done}/{L.adset.total} conjuntos</Chip>
                              <Chip>{L.ad.done}/{L.ad.total} anúncios</Chip>
                            </div>
                            <div>
                              <div className="mb-1 text-[11px] text-subtle-foreground">Progresso</div>
                              <div className="flex items-center gap-3">
                                <div className="flex h-3 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={seg.pct} aria-valuemin={0} aria-valuemax={100}>
                                  <div className="h-full bg-emerald-500 transition-all" style={{ width: `${seg.donePct}%` }} />
                                  <div className="h-full bg-red-500 transition-all" style={{ width: `${seg.failPct}%` }} />
                                </div>
                                <span className="w-10 text-right text-[12px] tabular-nums text-muted-foreground">{seg.pct}%</span>
                              </div>
                            </div>
                          </>
                        )}
                        {L.campaign.done > 0 && (
                          <Link href={`/campanhas?contas=${j.accountIds.join(",")}`} className="inline-flex h-7 items-center gap-1.5 rounded-[9px] bg-primary px-2.5 text-[0.8rem] font-semibold text-primary-foreground hover:bg-primary/80">
                            <ExternalLink className="size-3.5" /> Ver campanhas criadas
                          </Link>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-2 text-[12px] text-subtle-foreground">
                        <span className="tabular-nums"># {j.id.slice(0, 8)}</span>
                        <span>
                          {j.durationMs !== null && ["done", "partial", "failed"].includes(j.status) ? `Processado em ${formatDuration(j.durationMs)} · ` : ""}{relativeTime(j.createdAt, now)}
                        </span>
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {w && j.status === "draft" && !j.deleted && <Link href={`/criar-campanha?rascunho=${j.id}`} className="px-1 text-[13px] text-primary underline-offset-4 hover:underline">Continuar</Link>}
                          {w && ["queued", "running"].includes(j.status) && <ActionButton variant="destructive" confirmText="Cancelar este lote? Os itens pendentes não serão criados." run={cancelJob.bind(null, j.id)}>Cancelar</ActionButton>}
                          {w && j.stuck && <ActionButton run={backToDraft.bind(null, j.id)} confirmText="Apagar os itens deste lote e voltar a rascunho?">Voltar a rascunho</ActionButton>}
                          {w && !j.deleted && (
                            <Button variant="ghost" size="icon-sm" title="Reutilizar configuração" disabled={busy} onClick={() => reutilizar(j.id)}><Copy /><Sr>Reutilizar configuração</Sr></Button>
                          )}
                          {w && !j.deleted && j.failed > 0 && ["done", "partial", "failed"].includes(j.status) && (
                            <ActionButton variant="ghost" size="icon-sm" title="Tentar de novo os que falharam" run={retryFailed.bind(null, j.id)}><RotateCcw /><Sr>Tentar de novo os que falharam</Sr></ActionButton>
                          )}
                          {w && !j.deleted && canTrash(j.status) && (
                            <ActionButton variant="ghost" size="icon-sm" title="Mover para a lixeira" confirmText="Mover este lote para a lixeira?" run={moverParaLixeira.bind(null, j.id)}><Trash2 /><Sr>Mover para a lixeira</Sr></ActionButton>
                          )}
                          {w && j.deleted && (
                            <ActionButton variant="ghost" size="icon-sm" title="Restaurar" run={restaurarLote.bind(null, j.id)}><Undo2 /><Sr>Restaurar</Sr></ActionButton>
                          )}
                          {j.status !== "draft" && (
                            <Link href={isOpen ? "/fila" : `/fila?job=${j.id}`} scroll={false} title="Ver detalhes" aria-expanded={isOpen} className="inline-flex size-7 items-center justify-center rounded-lg hover:bg-muted">
                              <ChevronDown className={`size-4 transition-transform ${isOpen ? "rotate-180" : ""}`} /><Sr>Ver detalhes</Sr>
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="animate-in fade-in-0 slide-in-from-top-2 mt-4 border-t border-border pt-4 duration-200">
                        <DataTable id="fila-itens" columns={colunas} rows={items} rowKey={(i) => i.id} empty="Este lote não tem itens." />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PageCard>
    </div>
  );
}
