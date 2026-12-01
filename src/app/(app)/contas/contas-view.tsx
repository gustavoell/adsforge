"use client";
import { AlertTriangle, Building2, Circle, DollarSign, Pencil, RefreshCw, Search, Wallet2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { noPayment, OWNERSHIP_LABEL, spentByCurrency, STATUS_CONTA } from "@/lib/contas";
import { formatMinor } from "@/lib/naming";
import { sincronizarTodas } from "./actions";
import { ContaMenu, CopyId } from "./conta-menu";
import { DetalhesConta, EditarApelido } from "./conta-modais";
import { AnunciosRejeitados, FazerLimpeza, VerificarSetup } from "./ferramentas";
import { sincronizarConta } from "./ferramentas-actions";
import { ImportarApelidos } from "./importar-apelidos";
import { Select } from "@/components/app/select";
import { IconBuildingStore } from "@/components/icons/tabler";
import { IconArchive } from "@/components/icons/tabler-perfis-bm";

export type ContaRow = {
  id: string; fbId: string; name: string; nickname: string | null; bm: string; ownership: "propria" | "cliente" | "indefinida";
  status: string | null; currency: string | null; timezone: string | null; fuso: string | null; spent: number | null; balance: number | null;
  paymentState: string | null; archived: boolean; lastSyncAt: string | null;
};

// status de conta na Meta, um por código, na ordem do painel de referência (valor gravado pela sincronização → rótulo)
const STATUS_OPTS = Object.entries(STATUS_CONTA).filter(([v]) => v !== "sumiu").map(([v, s]) => [v, s.label] as const);

export type LimpezaRow = { id: string; quando: string; contaId: string | null; quem: string; acao: string; total: number; feitas: number; puladas: number; erros: number };

function SelectBtn({ label, w, icon, value, onChange, children }: { label: string; w: string; icon: ReactNode; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className={`relative ${w}`}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40">{children}</Select>
    </label>
  );
}

const quando = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR") : "nunca");

export function ContasView({ rows, dono, limpezas }: { rows: ContaRow[]; dono: boolean; limpezas: LimpezaRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState("ativas");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [moeda, setMoeda] = useState("");
  const [origem, setOrigem] = useState("");
  const [editando, setEditando] = useState<ContaRow | null>(null);
  const [detalhe, setDetalhe] = useState<ContaRow | null>(null);
  const [rejeitados, setRejeitados] = useState<ContaRow | null>(null);
  const [setup, setSetup] = useState<ContaRow | null>(null);
  const [limpeza, setLimpeza] = useState<ContaRow | null>(null);
  const [syncing, startSync] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const ativasTab = useMemo(() => rows.filter((r) => !r.archived), [rows]);
  const arquivadas = useMemo(() => rows.filter((r) => r.archived), [rows]);
  const statuses = [...new Set(rows.map((r) => r.status).filter(Boolean))] as string[];
  const moedas = [...new Set(rows.map((r) => r.currency).filter(Boolean))] as string[];
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (tab === "arquivadas" ? arquivadas : ativasTab).filter((r) =>
      (!t || `${r.name} ${r.fbId} ${r.nickname ?? ""}`.toLowerCase().includes(t)) &&
      (!status || r.status === status) && (!moeda || r.currency === moeda) && (!origem || r.ownership === origem));
  }, [tab, q, status, moeda, origem, ativasTab, arquivadas]);
  const syncConta = (r: ContaRow) => startSync(async () => {
    setMsg(null);
    const res = await sincronizarConta(r.id);
    setMsg(res.ok ? { ok: true, text: `${r.nickname || r.name} sincronizada.` } : { ok: false, text: res.error });
    router.refresh();
  });
  const invest = spentByCurrency(ativasTab.map((r) => ({ amount_spent: r.spent, currency: r.currency })));

  const colunas: Column<ContaRow>[] = [
    {
      id: "conta", header: "Conta", sortable: true, sortValue: (r) => r.nickname || r.name,
      cell: (r) => (
        <div className="min-w-44 py-1.5">
          <div className="flex items-center gap-1.5 font-semibold">
            {r.name}
            {noPayment(r.paymentState, r.lastSyncAt) && <span title="Sem forma de pagamento verificada" className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-400"><AlertTriangle className="size-3" /> Pagamento não verificado</span>}
          </div>
          <div className="text-[11px] text-muted-foreground">{r.bm || "Sem BM"}</div>
        </div>
      ),
    },
    // ID sem o "act_", como na referência
    { id: "id", header: "ID da Conta", sortable: true, sortValue: (r) => r.fbId, cell: (r) => <span className="inline-flex rounded-md bg-background px-2 py-1"><CopyId value={r.fbId.replace(/^act_/, "")} /></span> },
    {
      id: "apelido", header: "Apelido", sortable: true, sortValue: (r) => r.nickname,
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5">
          {r.nickname ?? <span className="italic text-muted-foreground">Sem apelido</span>}
          {dono && <button type="button" aria-label="Editar apelido" title="Editar apelido" onClick={() => setEditando(r)} className="rounded p-0.5 text-muted-foreground hover:text-foreground"><Pencil className="size-3.5" /></button>}
        </span>
      ),
    },
    { id: "origem", header: "Origem", sortable: true, sortValue: (r) => r.ownership, cell: (r) => <span className="inline-flex rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">{OWNERSHIP_LABEL[r.ownership]}</span> },
    {
      id: "status", header: "Status", sortable: true, sortValue: (r) => r.status,
      cell: (r) => r.status ? <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CONTA[r.status]?.tone ?? "bg-muted"}`}>• {STATUS_CONTA[r.status]?.label ?? r.status}</span> : "—",
    },
    { id: "moeda", header: "Moeda", sortable: true, sortValue: (r) => r.currency, cell: (r) => r.currency ?? "—" },
    { id: "fuso", header: "Fuso", sortable: true, sortValue: (r) => r.fuso, cell: (r) => <span title={r.timezone ?? undefined}>{r.fuso ?? "—"}</span> },
    { id: "gasto", header: "Gasto Total", sortable: true, sortValue: (r) => r.spent, cell: (r) => formatMinor(r.spent, r.currency) },
    { id: "saldo", header: "Saldo", defaultVisible: false, sortable: true, sortValue: (r) => r.balance, cell: (r) => formatMinor(r.balance, r.currency) },
    { id: "sync", header: "Última Sync", sortable: true, sortValue: (r) => r.lastSyncAt, cell: (r) => quando(r.lastSyncAt) },
    {
      id: "acoes", header: "",
      cell: (r) => <ContaMenu id={r.id} archived={r.archived} ownership={r.ownership} dono={dono} onEdit={() => setEditando(r)} onDetails={() => setDetalhe(r)} onRejeitados={() => setRejeitados(r)} onSetup={() => setSetup(r)} onLimpeza={() => setLimpeza(r)} onSync={() => syncConta(r)} />,
    },
  ];

  const nomeConta = (id: string | null) => { const c = rows.find((r) => r.id === id); return c ? c.nickname || c.name : "—"; };
  const colLimpezas: Column<LimpezaRow>[] = [
    { id: "data", header: "Data", sortable: true, sortValue: (l) => l.quando, cell: (l) => quando(l.quando) },
    { id: "conta", header: "Conta", sortable: true, sortValue: (l) => nomeConta(l.contaId), cell: (l) => nomeConta(l.contaId) },
    { id: "quem", header: "Quem", sortable: true, sortValue: (l) => l.quem, cell: (l) => l.quem },
    { id: "acao", header: "Ação", sortable: true, sortValue: (l) => l.acao, cell: (l) => (l.acao === "excluir" ? "Excluir" : "Arquivar") },
    { id: "total", header: "Selecionadas", sortable: true, sortValue: (l) => l.total, cell: (l) => l.total },
    { id: "feitas", header: "Feitas", sortable: true, sortValue: (l) => l.feitas, cell: (l) => l.feitas },
    { id: "puladas", header: "Puladas", sortable: true, sortValue: (l) => l.puladas, cell: (l) => l.puladas },
    { id: "erros", header: "Erros", sortable: true, sortValue: (l) => l.erros, cell: (l) => l.erros },
  ];

  const nAtivas = ativasTab.filter((r) => r.status === "ativa").length;
  const abas = [{ id: "ativas", label: "Contas" }, ...(dono ? [{ id: "limpezas", label: "Limpezas" }] : []), { id: "arquivadas", label: "Arquivadas" }];
  const kpi = "flex h-[86px] items-center gap-4 rounded-[14px] border border-border bg-background px-5";
  const icone = "flex size-11 shrink-0 items-center justify-center rounded-[10px]";

  return (
    <div>
      <section className="rounded-2xl border border-border bg-card p-6">
        <h1 className="sr-only">Contas de anúncio</h1>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] text-muted-foreground">{ativasTab.length} {ativasTab.length === 1 ? "conta" : "contas"} • {nAtivas} {nAtivas === 1 ? "ativa" : "ativas"}</p>
          {dono && (
            <div className="flex items-center gap-2">
              <ImportarApelidos contas={rows} />
              <Button
                variant="ghost" size="icon" aria-label="Sincronizar contas" title="Sincronizar contas" disabled={syncing}
                onClick={() => startSync(async () => { setMsg(null); const r = await sincronizarTodas(); setMsg({ ok: r.ok, text: r.ok ? r.msg : r.error }); router.refresh(); })}
              ><RefreshCw className={syncing ? "animate-spin" : ""} /></Button>
              <Link href="/conexoes" className="inline-flex h-9 w-[165px] items-center justify-center gap-1.5 rounded-[8px] bg-primary text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary/80">
                Conectar Facebook
              </Link>
            </div>
          )}
        </div>
        <div role="tablist" className="mt-6 flex gap-1">
          {abas.map((t) => (
            <button
              key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`h-[29px] rounded-[8px] px-3 text-[14px] font-medium transition-colors ${tab === t.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >{t.label}</button>
          ))}
        </div>
        <div className="mt-4">
          {tab === "limpezas" ? <DataTable id="contas-limpezas" columns={colLimpezas} rows={limpezas} rowKey={(l) => l.id} empty="Nenhuma limpeza realizada ainda" /> : <div className="space-y-4">
            {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-500/10 text-emerald-400" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className={kpi}>
                <span className={`${icone} bg-primary/15 text-primary`}><Wallet2 className="size-5" /></span>
                <div><div className="text-[14px] text-muted-foreground">Total de Contas</div><div className="text-2xl leading-8 font-bold tabular-nums">{ativasTab.length}</div></div>
              </div>
              <div className={kpi}>
                <span className={`${icone} bg-emerald-500/15 text-emerald-400`}><DollarSign className="size-5" /></span>
                <div><div className="text-[14px] text-muted-foreground">Total Investido</div><div className="text-2xl leading-8 font-bold tabular-nums">{invest.length ? invest.map((i) => <div key={i.currency}>{formatMinor(i.total, i.currency)}</div>) : "—"}</div></div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="relative w-[295px] max-w-full">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
                <input
                  type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, ID ou apelido" aria-label="Buscar por nome, ID ou apelido"
                  className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none transition-colors placeholder:text-subtle-foreground hover:border-white/15 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                />
              </label>
              <SelectBtn label="Status" w="w-[196px]" icon={<Circle className="size-4" />} value={status} onChange={setStatus}>
                <option value="">Todos os status</option>
                {STATUS_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                {statuses.filter((s) => !STATUS_OPTS.some(([v]) => v === s)).map((s) => <option key={s} value={s}>{s}</option>)}
              </SelectBtn>
              <SelectBtn label="Moeda" w="w-[176px]" icon={<DollarSign className="size-4" />} value={moeda} onChange={setMoeda}>
                <option value="">Todas moedas</option>
                {moedas.map((m) => <option key={m} value={m}>{m}</option>)}
              </SelectBtn>
              <SelectBtn label="Origem" w="w-[196px]" icon={<Building2 className="size-4" />} value={origem} onChange={setOrigem}>
                <option value="">Todas as origens</option>
                {Object.entries(OWNERSHIP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </SelectBtn>
            </div>
            <DataTable id="contas" columns={colunas} rows={shown} rowKey={(r) => r.id} selectable empty={
              <span className="flex flex-col items-center gap-3 text-muted-foreground">{tab === "arquivadas" ? <IconArchive className="size-8 text-muted-foreground/50" /> : <IconBuildingStore className="size-8 text-muted-foreground/50" />}<span><span className="block text-[14px] font-medium">{tab === "arquivadas" ? "Nenhuma conta arquivada" : "Nenhuma conta de anúncio encontrada"}</span><span className="block text-[12px]">Tente ajustar os filtros ou criar um novo item</span></span></span>
            } />
          </div>}
        </div>
      </section>
      <EditarApelido conta={editando} onClose={() => setEditando(null)} />
      <DetalhesConta conta={detalhe} onClose={() => setDetalhe(null)} />
      <AnunciosRejeitados conta={rejeitados} onClose={() => setRejeitados(null)} />
      <VerificarSetup conta={setup} onClose={() => setSetup(null)} />
      {dono && <FazerLimpeza conta={limpeza} onClose={() => setLimpeza(null)} />}
    </div>
  );
}
