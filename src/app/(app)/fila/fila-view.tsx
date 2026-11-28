"use client";
import { AppWindow, ArchiveRestore, ArrowUpDown, Check, ChevronRight, Clock, Download, ExternalLink, Filter, Folder, LayoutGrid, List, ListChecks, Play, RefreshCw, RotateCcw, Search, Store, Trash2, Undo2, User, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ActionButton } from "@/components/action-button";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { canTrash, ERROR_KIND_LABEL, JOB_LABEL } from "@/lib/bulk/queue";
import { toCsv } from "@/lib/csv";
import { BID_LABEL, CONN_KIND_LABEL, exportRows, formatDuration, inTab, ITEM_LABEL, LEVEL_LABEL, progressSegments, relativeTime, TABS, type TabId, type summarizeItems } from "@/lib/fila";
import { backToDraft, cancelJob, itensParaExportar, moverParaLixeira, restaurarLote, retryFailed, reutilizarConfig } from "./actions";
import { Select } from "@/components/app/select";

export type FilaJob = {
  id: string; name: string; status: string; total: number; done: number; failed: number; createdAt: string; stuck: boolean;
  accounts: string; accountIds: string[]; mine: boolean; deleted: boolean; existing: boolean; bid: string | null;
  connectionIds: string[]; connectionName: string | null; connectionKind: string | null;
  levels: ReturnType<typeof summarizeItems>["levels"]; kinds: string[]; durationMs: number | null;
};
export type FilaItem = { id: string; level: string; name: string; status: string; error: string | null; errorKind: string | null; account: string };

const tone = (s: string) => (s === "failed" ? "bg-destructive/15 text-destructive" : s === "done" ? "bg-emerald-500/15 text-emerald-400" : s === "partial" ? "bg-amber-500/15 text-amber-400" : s === "canceled" || s === "draft" ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary");
const Badge = ({ s, children }: { s: string; children: React.ReactNode }) => <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone(s)}`}>{children}</span>;
// cartão do lote como na referência: pílulas de 20px, contorno fraco, 10px/500
const Chip = ({ children }: { children: React.ReactNode }) => <span className="inline-flex h-5 items-center gap-1 rounded-full border border-border/40 bg-muted/30 px-1.5 text-[10px] font-medium tabular-nums text-foreground">{children}</span>;
const Conta = ({ done, total }: { done: number; total: number }) => <span className={done === total && total > 0 ? "text-[#4ade80]" : undefined}>{done} / {total}</span>;
const cor = (s: string) => (s === "failed" ? "text-[#f87171]" : s === "done" ? "text-[#4ade80]" : s === "partial" ? "text-amber-400" : s === "canceled" || s === "draft" ? "text-muted-foreground" : "text-primary");
const Sr = ({ children }: { children: React.ReactNode }) => <span className="sr-only">{children}</span>;

const STATS = [
  { key: "queued", label: "Anúncios na fila", icon: Clock, box: "text-amber-400", num: "" },
  { key: "running", label: "Anúncios processando", icon: Play, box: "text-blue-400", num: "text-blue-400" },
  { key: "done", label: "Anúncios criados", icon: Check, box: "text-emerald-400", num: "text-emerald-400" },
  { key: "failed", label: "Anúncios com falha", icon: X, box: "text-red-400", num: "text-red-400" },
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

  const novos = jobs.filter((j) => j.status === "done" && !j.deleted && now - new Date(j.createdAt).getTime() < 864e5).length;
  const accent = (s: string) => (s === "done" ? "border-l-[#4ade80]" : s === "failed" ? "border-l-red-500" : ["running", "queued", "publishing", "partial"].includes(s) ? "border-l-amber-500" : "border-l-zinc-500");
  const statusIcon = (s: string) => (s === "failed" ? <X className={`size-4 ${cor(s)}`} /> : s === "done" ? <Check className={`size-4 ${cor(s)}`} /> : s === "draft" || s === "canceled" ? null : <Clock className={`size-4 ${cor(s)}`} />);

  return (
    <div className="space-y-4">
      <div className="grid min-h-[67px] grid-cols-2 items-center rounded-[14px] bg-muted/50 lg:grid-cols-4">
        {STATS.map((s) => (
          <div key={s.key} className="flex items-center gap-3 px-5 py-2">
            <s.icon className={`size-4 shrink-0 ${s.box}`} />
            <div>
              <div className={`text-[18px] leading-6 font-bold tabular-nums ${s.num || s.box}`}>{kpis[s.key]}</div>
              <div className="text-[12px] text-muted-foreground">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-[10px] bg-muted p-[3px]">
        {tabs.map((t) => (
          <button
            key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)} title={`${t.count} ${t.count === 1 ? "lote" : "lotes"}`}
            className={`flex h-[26px] items-center rounded-[8px] px-3 text-[12px] font-medium transition-colors ${tab === t.id ? "bg-white/6 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <section className="rounded-[14px] bg-muted/30 p-6">
        <h1 className="sr-only">Fila de processamento</h1>
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[16px] font-semibold">
              <ListChecks className="size-4" />
              {novos > 0 && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[12px] font-medium text-emerald-400">{novos} {novos === 1 ? "novo" : "novos"}</span>}
              <span className="text-[14px] font-normal text-muted-foreground">({shown.length} {shown.length === 1 ? "registro" : "registros"})</span>
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" className="h-8 text-[12px] font-medium" disabled={busy || !shown.some((j) => j.status !== "draft")} onClick={exportar}><Download className="size-3.5" /> Exportar CSV</Button>
              <Button variant="ghost" className="size-8 p-0" title="Atualizar" onClick={() => start(() => router.refresh())}><RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} /><Sr>Atualizar</Sr></Button>
            </div>
          </div>

          {msg && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{msg}</p>}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative w-[280px] max-w-full">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle-foreground" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: nome, perfil, conta…" aria-label="Buscar"
                  className="h-7 w-full rounded-[8px] border border-input bg-white/6 pl-8 pr-3 text-[12px] outline-none placeholder:text-subtle-foreground focus-visible:border-ring" />
              </label>
              <SelectBtn label="Tipo" w={66} value={tipo} onChange={setTipo}>
                <option value="">Tipo</option><option value="novo">Novo lote</option><option value="existente">Campanha existente</option>
              </SelectBtn>
              <SelectBtn label="Lance" w={73} value={lance} onChange={setLance}>
                <option value="">Lance</option>{lances.map((b) => <option key={b} value={b}>{BID_LABEL[b] ?? b}</option>)}
              </SelectBtn>
              <SelectBtn label="Classe de erro" w={140} icon={<Filter className="size-3" />} value={erro} onChange={setErro}>
                <option value="">Classe de erro</option>{Object.entries(ERROR_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </SelectBtn>
              <SelectBtn label="Perfil" w={141} icon={<Users className="size-3" />} value={conexao} onChange={setConexao}>
                <option value="">Todos os perfis</option>{connections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SelectBtn>
            </div>
            <div className="flex justify-end">
              <SelectBtn label="Ordenar" w={135} icon={<ArrowUpDown className="size-3" />} value={ordem} onChange={(v) => setOrdem(v as "novos" | "antigos")}>
                <option value="novos">Mais recentes</option><option value="antigos">Mais antigos</option>
              </SelectBtn>
            </div>
          </div>

          {!shown.length ? (
            <EmptyState icon={ListChecks} title="Nenhum lote por aqui" text={jobs.length ? "Ajuste a aba, a busca ou os filtros." : "Os lotes criados em Criar campanha aparecem aqui."} />
          ) : (
            <ul className="space-y-4">
              {shown.map((j) => {
                const seg = progressSegments(j.done, j.failed, j.total);
                const w = canWrite && j.mine;
                const isOpen = j.id === openId;
                const L = j.levels;
                const fin = ["done", "partial", "failed"].includes(j.status);
                const processado = j.durationMs !== null && fin;
                return (
                  <li key={j.id} className={`rounded-[14px] border border-l-[3px] border-border/50 bg-card/50 p-5 backdrop-blur-sm ${accent(j.status)} ${isOpen ? "ring-1 ring-primary/60" : ""}`}>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      {statusIcon(j.status)}
                      <span className={`inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium ${cor(j.status)}`}>{JOB_LABEL[j.status] ?? j.status}</span>
                      {j.connectionName && (
                        <span className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
                          <span className="grid size-4 place-items-center rounded-full border border-primary/20 bg-primary/20 text-[8px] font-semibold text-primary">{j.connectionName.slice(0, 1).toUpperCase()}</span>
                          {j.connectionName}
                        </span>
                      )}
                      {j.connectionKind && (
                        <span className={`inline-flex h-5 items-center gap-1 rounded-full border px-1.5 text-[10px] font-medium ${j.connectionKind === "app" ? "border-violet-800 bg-violet-500/10 text-violet-400" : "border-blue-800 bg-blue-500/10 text-blue-400"}`}>
                          {j.connectionKind === "app" ? <LayoutGrid className="size-3" /> : <User className="size-3" />}{CONN_KIND_LABEL[j.connectionKind] ?? j.connectionKind}
                        </span>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:ml-auto">
                        <span className="px-2 py-1 font-mono"># {j.id.slice(0, 8)}</span>
                        <span className="flex flex-wrap items-center gap-1">
                          <Clock className="size-3.5" />
                          {processado && <span className="font-medium">Processado em {formatDuration(j.durationMs!)}</span>}
                          <span className={processado ? "text-[10px] text-muted-foreground/60" : "font-medium"}>{processado ? "· " : ""}{relativeTime(j.createdAt, now)}</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {w && j.status === "draft" && !j.deleted && <Link href={`/criar-campanha?rascunho=${j.id}`} className="px-1 text-[14px] text-primary underline-offset-4 hover:underline">Continuar</Link>}
                          {w && ["queued", "running"].includes(j.status) && <ActionButton variant="destructive" confirmText="Cancelar este lote? Os itens pendentes não serão criados." run={cancelJob.bind(null, j.id)}>Cancelar</ActionButton>}
                          {w && j.stuck && <ActionButton run={backToDraft.bind(null, j.id)} confirmText="Apagar os itens deste lote e voltar a rascunho?">Voltar a rascunho</ActionButton>}
                          {j.status !== "draft" && (
                            <Link href={`/fila?job=${j.id}`} scroll={false} title="Ver detalhes" className="inline-flex size-8 items-center justify-center rounded-[8px] text-muted-foreground hover:bg-accent hover:text-primary">
                              <List className="size-4" /><Sr>Ver detalhes</Sr>
                            </Link>
                          )}
                          {w && !j.deleted && (
                            <Button variant="ghost" className="size-8 p-0 text-muted-foreground hover:text-primary" title="Reutilizar configuração" disabled={busy} onClick={() => reutilizar(j.id)}><Undo2 className="size-4" /><Sr>Reutilizar configuração</Sr></Button>
                          )}
                          {w && !j.deleted && j.failed > 0 && fin && (
                            <ActionButton variant="ghost" size="icon-sm" title="Tentar de novo os que falharam" run={retryFailed.bind(null, j.id)}><RotateCcw /><Sr>Tentar de novo os que falharam</Sr></ActionButton>
                          )}
                          {w && !j.deleted && canTrash(j.status) && (
                            <ActionButton variant="ghost" size="icon-sm" title="Mover para a lixeira" confirmText="Mover este lote para a lixeira?" run={moverParaLixeira.bind(null, j.id)}><Trash2 /><Sr>Mover para a lixeira</Sr></ActionButton>
                          )}
                          {w && j.deleted && (
                            <ActionButton variant="ghost" size="icon-sm" title="Restaurar" run={restaurarLote.bind(null, j.id)}><ArchiveRestore /><Sr>Restaurar</Sr></ActionButton>
                          )}
                          {j.status !== "draft" && (
                            <Link href={isOpen ? "/fila" : `/fila?job=${j.id}`} scroll={false} title="Expandir" aria-expanded={isOpen} className="inline-flex size-8 items-center justify-center rounded-[8px] hover:bg-accent">
                              <ChevronRight className={`size-4 transition-transform ${isOpen ? "rotate-90" : ""}`} /><Sr>Expandir</Sr>
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* nome da campanha (o servidor grava no lote ao publicar), contagens, pílulas e progresso como na referência */}
                    <h3 className="line-clamp-2 break-words text-[16px] font-semibold leading-6">{j.name}</h3>
                    {j.status !== "draft" && (
                      <>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <span>{j.done + j.failed}/{j.total} itens</span>
                          <span className="flex items-center gap-0.5 text-[#4ade80]"><Check className="size-3" /> {j.done} sucesso</span>
                          {j.failed > 0 && <span className="flex items-center gap-0.5 text-[#f87171]"><X className="size-3" /> {j.failed} falha</span>}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Chip><Store className="size-3 text-[#4ade80]" />{j.accountIds.length} {j.accountIds.length === 1 ? "conta" : "contas"}</Chip>
                          <Chip><Folder className="size-3 text-primary" /><Conta done={L.campaign.done} total={L.campaign.total} /> {L.campaign.total === 1 ? "campanha" : "campanhas"}</Chip>
                          <Chip><LayoutGrid className="size-3 text-orange-400" /><Conta done={L.adset.done} total={L.adset.total} /> {L.adset.total === 1 ? "conjunto" : "conjuntos"}</Chip>
                          <Chip><AppWindow className="size-3 text-purple-400" /><Conta done={L.ad.done} total={L.ad.total} /> {L.ad.total === 1 ? "anúncio" : "anúncios"}</Chip>
                        </div>
                        <div className="mt-4">
                          <div className="mb-1.5 flex items-center justify-between text-xs"><span className="text-[11px] text-muted-foreground">Progresso</span><span className="text-[13px] font-semibold tabular-nums">{seg.pct}%</span></div>
                          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-primary/20" role="progressbar" aria-valuenow={seg.pct} aria-valuemin={0} aria-valuemax={100}>
                            <div className="h-full bg-primary transition-all" style={{ width: `${seg.donePct}%` }} />
                            <div className="h-full bg-red-500 transition-all" style={{ width: `${seg.failPct}%` }} />
                          </div>
                        </div>
                      </>
                    )}
                    {L.campaign.done > 0 && (
                      <Link href={`/campanhas?contas=${j.accountIds.join(",")}`} className="mt-3 inline-flex h-9 items-center gap-2 rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                        <ExternalLink className="size-4" /> Ver campanhas criadas
                      </Link>
                    )}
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
      </section>
    </div>
  );
}

// select nativo com cara de botão pequeno (28px, 12px/500) e chevron
function SelectBtn({ label, w, icon, value, onChange, children }: { label: string; w: number; icon?: React.ReactNode; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="relative inline-flex h-7 items-center rounded-[8px] border border-input bg-white/6 text-[12px] font-medium hover:border-primary/50" style={{ width: w }}>
      {icon && <span className="pointer-events-none absolute left-2 text-muted-foreground">{icon}</span>}
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`h-full w-full bg-transparent pr-2 outline-none ${icon ? "pl-6" : "pl-2.5"}`}>{children}</Select>
    </label>
  );
}
