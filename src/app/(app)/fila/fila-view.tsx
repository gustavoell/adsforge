"use client";
import { AppWindow, ArchiveRestore, ArrowUpDown, Check, ChevronRight, Clock, Download, ExternalLink, Filter, Folder, Hourglass, LayoutGrid, List, ListChecks, Play, RefreshCw, RotateCcw, Search, Store, Trash2, Undo2, User, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { ActionButton } from "@/components/action-button";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { canTrash, ERROR_KIND_LABEL, JOB_LABEL } from "@/lib/bulk/queue";
import { toCsv } from "@/lib/csv";
import { BID_LABEL, CONN_KIND_LABEL, exportRows, formatDuration, inTab, progressSegments, relativeTime, TABS, type TabId, type summarizeItems } from "@/lib/fila";
import { Arvore } from "./arvore";
import { backToDraft, cancelJob, itensDoLote, itensParaExportar, moverParaLixeira, restaurarLote, retryFailed, reutilizarConfig } from "./actions";
import { Select } from "@/components/app/select";

export type FilaJob = {
  id: string; name: string; status: string; total: number; done: number; failed: number; createdAt: string; stuck: boolean;
  accounts: string; accountIds: string[]; mine: boolean; deleted: boolean; existing: boolean; bid: string | null;
  connectionIds: string[]; connectionName: string | null; connectionKind: string | null;
  levels: ReturnType<typeof summarizeItems>["levels"]; kinds: string[]; durationMs: number | null;
};
export type FilaItem = { id: string; level: string; name: string; status: string; error: string | null; errorKind: string | null; account: string; accountId: string; parentId: string | null };

// cartão do lote como na referência: pílulas de 20px, contorno fraco, 10px/500
const Chip = ({ children }: { children: React.ReactNode }) => <span className="inline-flex h-5 items-center gap-1 rounded-full border border-border/40 bg-muted/30 px-1.5 text-[10px] font-medium tabular-nums text-foreground">{children}</span>;
const Conta = ({ done, total }: { done: number; total: number }) => <span className={done === total && total > 0 ? "text-[#4ade80]" : undefined}>{done} / {total}</span>;
const cor = (s: string) => (s === "failed" ? "text-[#f87171]" : s === "done" ? "text-[#4ade80]" : s === "partial" ? "text-amber-400" : s === "canceled" || s === "draft" ? "text-muted-foreground" : "text-primary");
const Sr = ({ children }: { children: React.ReactNode }) => <span className="sr-only">{children}</span>;

// rótulos e cores da referência (número da fila em branco)
const STATS = [
  { key: "queued", label: "Anúncios na Fila", icon: Clock, box: "text-amber-400", num: "text-foreground" },
  { key: "running", label: "Anúncios Processando", icon: Play, box: "text-sky-400", num: "text-sky-400" },
  { key: "done", label: "Anúncios Criados", icon: Check, box: "text-[#4ade80]", num: "text-[#4ade80]" },
  { key: "failed", label: "Anúncios com Falha", icon: X, box: "text-red-500", num: "text-red-500" },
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
  // lotes abertos: abrem e fecham na hora (sem recarregar a página), vários ao mesmo tempo, como na referência
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set(openId ? [openId] : []));
  const [itensDe, setItensDe] = useState<Record<string, FilaItem[]>>(() => (openId ? { [openId]: items } : {}));
  // o Next guarda esta tela ao sair; ao voltar de "Criar Campanha" com ?job=, abre o lote novo mesmo assim
  const [visto, setVisto] = useState({ openId, items });
  if (visto.openId !== openId || visto.items !== items) {
    setVisto({ openId, items });
    if (openId) {
      if (visto.openId !== openId) setAbertos((a) => new Set(a).add(openId));
      setItensDe((m) => ({ ...m, [openId]: items }));
    }
  }
  const carregar = (id: string) => void itensDoLote(id).then((r) => { if (r.ok) setItensDe((m) => ({ ...m, [id]: r.items })); else setMsg(r.error); });
  const alternar = (id: string) => {
    const abrir = !abertos.has(id);
    setAbertos((a) => { const n = new Set(a); if (abrir) n.add(id); else n.delete(id); return n; });
    if (abrir && !itensDe[id]) carregar(id);
  };
  // a página se atualiza sozinha enquanto há lote rodando: a árvore aberta acompanha
  useEffect(() => {
    for (const id of abertos) if (["queued", "running", "publishing"].includes(jobs.find((j) => j.id === id)?.status ?? "")) carregar(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando chegam dados novos do servidor
  }, [jobs]);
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

  // árvore do lote aberto; o erro leva a classe junto, como antes na tabela
  const arvoreDe = (id: string) => (itensDe[id] ?? []).map((i) => ({ ...i, error: i.error ? `${i.error}${i.errorKind ? ` (${ERROR_KIND_LABEL[i.errorKind] ?? i.errorKind})` : ""}` : null }));

  const lances = [...new Set(jobs.map((j) => j.bid).filter((b): b is string => !!b))];
  const now = Date.now();

  const novos = jobs.filter((j) => j.status === "done" && !j.deleted && now - new Date(j.createdAt).getTime() < 864e5).length;
  const accent = (s: string) => (s === "done" ? "border-l-[#4ade80]" : s === "failed" ? "border-l-red-500" : ["running", "queued", "publishing", "partial"].includes(s) ? "border-l-amber-500" : "border-l-zinc-500");
  const statusIcon = (s: string) => (s === "failed" ? <X className={`size-4 ${cor(s)}`} /> : s === "done" ? <Check className={`size-4 ${cor(s)}`} /> : s === "draft" || s === "canceled" ? null : <Clock className={`size-4 ${cor(s)}`} />);

  return (
    <div>
      {/* contadores num quadro com contorno e divisórias, 24px acima das abas, como na referência */}
      <div className="mb-6 grid grid-cols-2 overflow-hidden rounded-[14px] border border-border bg-card/50 backdrop-blur-sm lg:grid-cols-4">
        {STATS.map((s, i) => (
          <div key={s.key} className={`flex items-center gap-3 border-border/50 px-4 py-3.5 ${i < 3 ? "lg:border-r" : ""}`}>
            <s.icon className={`size-4 shrink-0 ${s.box}`} />
            <div className="min-w-0">
              <div className={`text-lg font-bold leading-none tabular-nums ${s.num}`}>{kpis[s.key]}</div>
              <div className="mt-0.5 truncate text-[11px] leading-[17px] text-muted-foreground">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-[10px] bg-muted/50 p-1">
        {tabs.map((t) => (
          <button
            key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)} title={`${t.count} ${t.count === 1 ? "lote" : "lotes"}`}
            className={`flex h-[26px] items-center rounded-[8px] border px-2 text-[12px] font-medium transition-colors ${tab === t.id ? "border-input bg-input/30 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* cartão da lista: cabeçalho, filtros e lotes separados por 24px */}
      <section className="mt-10 flex flex-col gap-6 rounded-[14px] border border-border/50 bg-card/30 py-6 backdrop-blur-sm">
        <h1 className="sr-only">Fila de processamento</h1>
          <div className="flex items-center justify-between gap-2 px-6 pb-5">
            <span className="flex flex-wrap items-center gap-2 text-base font-semibold">
              <Hourglass className="size-4 text-muted-foreground" />
              {novos > 0 && <span className="ml-1 inline-flex animate-pulse items-center gap-1 rounded-full border border-[#4ade80]/50 bg-[#4ade80]/10 px-1.5 text-[10px] font-medium text-[#4ade80]"><Check className="size-2.5" />{novos} {novos === 1 ? "novo" : "novos"}</span>}
              <span className="ml-2 text-xs font-normal text-muted-foreground">({shown.length} {shown.length === 1 ? "registro" : "registros"})</span>
            </span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" className="h-8 gap-1 px-[9px] text-xs font-medium" disabled={busy || !shown.some((j) => j.status !== "draft")} onClick={exportar}><Download className="size-4" />Exportar CSV</Button>
              <Button variant="ghost" className="size-8 p-0" title="Atualizar" onClick={() => start(() => router.refresh())}><RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} /><Sr>Atualizar</Sr></Button>
            </div>
          </div>

          {msg && <p role="alert" className="mx-6 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{msg}</p>}
            <div className="flex flex-wrap items-start gap-2 px-6 pb-3">
              <label className="relative w-[280px] max-w-full">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: nome, perfil, conta…" aria-label="Buscar"
                  className="h-7 w-full rounded-[8px] border border-input bg-input/30 pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring" />
              </label>
              <SelectBtn label="Tipo" value={tipo} onChange={setTipo}>
                <option value="">Tipo</option><option value="novo">Novo lote</option><option value="existente">Campanha existente</option>
              </SelectBtn>
              <SelectBtn label="Lance" value={lance} onChange={setLance}>
                <option value="">Lance</option>{lances.map((b) => <option key={b} value={b}>{BID_LABEL[b] ?? b}</option>)}
              </SelectBtn>
              <SelectBtn label="Classe de erro" semSeta icon={<Filter className="size-3.5" />} value={erro} onChange={setErro}>
                <option value="">Classe de erro</option>{Object.entries(ERROR_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </SelectBtn>
              <SelectBtn label="Perfil" fraco icon={<Users className="size-3.5" />} value={conexao} onChange={setConexao}>
                <option value="">Todos os perfis</option>{connections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SelectBtn>
              <div className="ml-auto">
                <SelectBtn label="Ordenar" semSeta icon={<ArrowUpDown className="size-3.5" />} value={ordem} onChange={(v) => setOrdem(v as "novos" | "antigos")}>
                  <option value="novos">Mais recentes</option><option value="antigos">Mais antigos</option>
                </SelectBtn>
              </div>
            </div>

          <div className="px-6">
          {!shown.length ? (
            <EmptyState icon={ListChecks} title="Nenhum lote por aqui" text={jobs.length ? "Ajuste a aba, a busca ou os filtros." : "Os lotes criados em Criar campanha aparecem aqui."} />
          ) : (
            <ul className="space-y-4">
              {shown.map((j) => {
                const seg = progressSegments(j.done, j.failed, j.total);
                const w = canWrite && j.mine;
                const isOpen = abertos.has(j.id);
                const L = j.levels;
                const fin = ["done", "partial", "failed"].includes(j.status);
                const processado = j.durationMs !== null && fin;
                return (
                  <li key={j.id} className={`rounded-[14px] border border-l-[3px] border-border/50 bg-card/50 p-5 backdrop-blur-sm ${accent(j.status)}`}>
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
                            <button type="button" title="Ver detalhes" onClick={() => { if (!isOpen) alternar(j.id); }} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[8px] text-muted-foreground hover:bg-accent hover:text-primary">
                              <List className="size-4" /><Sr>Ver detalhes</Sr>
                            </button>
                          )}
                          {w && !j.deleted && (
                            <Button variant="ghost" className="size-8 p-0 text-muted-foreground hover:text-primary" title="Reutilizar configuração" disabled={busy} onClick={() => reutilizar(j.id)}><Undo2 className="size-4" /><Sr>Reutilizar configuração</Sr></Button>
                          )}
                          {w && !j.deleted && j.failed > 0 && fin && (
                            <ActionButton variant="ghost" size="icon-sm" className="size-8 text-muted-foreground hover:text-primary" title="Tentar de novo os que falharam" run={retryFailed.bind(null, j.id)}><RotateCcw /><Sr>Tentar de novo os que falharam</Sr></ActionButton>
                          )}
                          {w && !j.deleted && canTrash(j.status) && (
                            <ActionButton variant="ghost" size="icon-sm" className="size-8 text-muted-foreground hover:text-red-600" title="Mover para a lixeira" confirmText="Mover este lote para a lixeira?" run={moverParaLixeira.bind(null, j.id)}><Trash2 /><Sr>Mover para a lixeira</Sr></ActionButton>
                          )}
                          {w && j.deleted && (
                            <ActionButton variant="ghost" size="icon-sm" className="size-8 text-muted-foreground hover:text-primary" title="Restaurar" run={restaurarLote.bind(null, j.id)}><ArchiveRestore /><Sr>Restaurar</Sr></ActionButton>
                          )}
                          {j.status !== "draft" && (
                            <button type="button" title={isOpen ? "Recolher" : "Expandir"} aria-expanded={isOpen} onClick={() => alternar(j.id)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[8px] hover:bg-accent">
                              <ChevronRight className={`size-4 transition-transform ${isOpen ? "rotate-90" : ""}`} /><Sr>{isOpen ? "Recolher" : "Expandir"}</Sr>
                            </button>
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
                            {/* concluído: degradê verde por cima do trilho azul, como na referência; em andamento, azul */}
                            <div className={`h-full transition-all ${j.status === "done" ? "bg-gradient-to-r from-[#4ade80] to-[#4ade80]/80" : "bg-primary"}`} style={{ width: `${seg.donePct}%` }} />
                            <div className="h-full bg-red-500 transition-all" style={{ width: `${seg.failPct}%` }} />
                          </div>
                        </div>
                      </>
                    )}
                    {L.campaign.done > 0 && (
                      <Link href={`/campanhas?contas=${j.accountIds.join(",")}`} className="mt-3 inline-flex h-9 items-center gap-2 rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                        <ExternalLink className="size-4" />Ver campanhas criadas
                      </Link>
                    )}
                    {isOpen && (itensDe[j.id] ? <Arvore items={arvoreDe(j.id)} /> : <p className="mt-4 border-t border-dashed border-border pt-4 text-xs text-muted-foreground">Carregando detalhes...</p>)}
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

// filtro com cara de botão pequeno (28px, 12px) do tamanho do texto, como na referência:
// ícone antes do texto (Classe de erro, Perfil, Ordenar) e seta de 14px depois (Tipo, Lance, Perfil)
function SelectBtn({ label, icon, semSeta, fraco, value, onChange, children }: { label: string; icon?: React.ReactNode; semSeta?: boolean; fraco?: boolean; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className={`relative inline-flex h-7 items-center rounded-[8px] border border-input bg-input/30 text-xs shadow-xs hover:bg-accent ${fraco ? "font-normal" : "font-medium"}`}>
      {icon && <span className="pointer-events-none absolute left-2.5 flex text-muted-foreground">{icon}</span>}
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
        className={`h-full gap-1.5 bg-transparent pr-2.5 outline-none hover:bg-transparent [&_svg]:size-3.5 [&_svg]:opacity-100 ${icon ? (fraco ? "pl-[30px]" : "pl-7") : "pl-2.5"} ${semSeta ? "[&>span:last-child]:hidden" : ""}`}>{children}</Select>
    </label>
  );
}
