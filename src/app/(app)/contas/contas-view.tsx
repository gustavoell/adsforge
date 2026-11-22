"use client";
import { AlertTriangle, RefreshCw, Wallet, Wallet2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { selectClass, FilterBar } from "@/components/app/filter-bar";
import { KpiCard } from "@/components/app/kpi-card";
import { PageCard } from "@/components/app/page-card";
import { Button } from "@/components/ui/button";
import { noPayment, OWNERSHIP_LABEL, spentByCurrency, STATUS_TONE } from "@/lib/contas";
import { formatMinor } from "@/lib/naming";
import { sincronizarTodas } from "./actions";
import { ContaMenu, CopyId } from "./conta-menu";
import { DetalhesConta, EditarApelido } from "./conta-modais";
import { AnunciosRejeitados, FazerLimpeza, VerificarSetup } from "./ferramentas";
import { ImportarApelidos } from "./importar-apelidos";

export type ContaRow = {
  id: string; fbId: string; name: string; nickname: string | null; bm: string; ownership: "propria" | "cliente" | "indefinida";
  status: string | null; currency: string | null; timezone: string | null; spent: number | null; balance: number | null;
  paymentState: string | null; archived: boolean; lastSyncAt: string | null;
};

export type LimpezaRow = { id: string; quando: string; contaId: string | null; quem: string; acao: string; total: number; feitas: number; puladas: number; erros: number };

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
  const invest = spentByCurrency(ativasTab.map((r) => ({ amount_spent: r.spent, currency: r.currency })));

  const colunas: Column<ContaRow>[] = [
    {
      id: "conta", header: "Conta", sortable: true, sortValue: (r) => r.nickname || r.name,
      cell: (r) => (
        <div className="min-w-44">
          <div className="flex items-center gap-1.5 font-medium">
            {r.name}
            {noPayment(r.paymentState, r.lastSyncAt) && <span title="Sem forma de pagamento verificada" className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-400"><AlertTriangle className="size-3" /> Pagamento</span>}
          </div>
          <div className="text-xs text-muted-foreground">{r.bm || "Sem BM"}</div>
        </div>
      ),
    },
    { id: "id", header: "ID", sortable: true, sortValue: (r) => r.fbId, cell: (r) => <CopyId value={r.fbId} /> },
    { id: "apelido", header: "Apelido", sortable: true, sortValue: (r) => r.nickname, cell: (r) => r.nickname ?? "—" },
    { id: "origem", header: "Origem", sortable: true, sortValue: (r) => r.ownership, cell: (r) => OWNERSHIP_LABEL[r.ownership] },
    {
      id: "status", header: "Status", sortable: true, sortValue: (r) => r.status,
      cell: (r) => r.status ? <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_TONE[r.status] ?? "bg-muted"}`}>{r.status}</span> : "—",
    },
    { id: "moeda", header: "Moeda", sortable: true, sortValue: (r) => r.currency, cell: (r) => r.currency ?? "—" },
    { id: "fuso", header: "Fuso", sortable: true, sortValue: (r) => r.timezone, cell: (r) => r.timezone ?? "—" },
    { id: "gasto", header: "Gasto total", sortable: true, sortValue: (r) => r.spent, cell: (r) => formatMinor(r.spent, r.currency) },
    { id: "saldo", header: "Saldo", sortable: true, sortValue: (r) => r.balance, cell: (r) => formatMinor(r.balance, r.currency) },
    { id: "sync", header: "Última sincronização", sortable: true, sortValue: (r) => r.lastSyncAt, cell: (r) => quando(r.lastSyncAt) },
    {
      id: "acoes", header: "",
      cell: (r) => <ContaMenu id={r.id} archived={r.archived} ownership={r.ownership} dono={dono} onEdit={() => setEditando(r)} onDetails={() => setDetalhe(r)} onRejeitados={() => setRejeitados(r)} onSetup={() => setSetup(r)} onLimpeza={() => setLimpeza(r)} />,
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

  return (
    <div className="space-y-4">
      <PageCard
        icon={Wallet} title="Contas de anúncio"
        subtitle={`${ativasTab.length} ${ativasTab.length === 1 ? "conta" : "contas"} • ${ativasTab.filter((r) => r.status === "ativa").length} ${ativasTab.filter((r) => r.status === "ativa").length === 1 ? "ativa" : "ativas"}`}
        tabs={[{ id: "ativas", label: "Contas", count: ativasTab.length }, { id: "arquivadas", label: "Arquivadas", count: arquivadas.length }, ...(dono ? [{ id: "limpezas", label: "Limpezas", count: limpezas.length }] : [])]} tab={tab} onTab={setTab}
        actions={dono && <>
          <ImportarApelidos contas={rows} />
          <Button
            variant="outline" disabled={syncing}
            onClick={() => startSync(async () => { setMsg(null); const r = await sincronizarTodas(); setMsg({ ok: r.ok, text: r.ok ? r.msg : r.error }); router.refresh(); })}
          ><RefreshCw className={syncing ? "animate-spin" : ""} /> Sincronizar</Button>
        </>}
      >
        {tab === "limpezas" ? <DataTable id="contas-limpezas" columns={colLimpezas} rows={limpezas} rowKey={(l) => l.id} empty="Nenhuma limpeza realizada ainda" /> : <div className="space-y-4">
          {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-500/10 text-emerald-400" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <KpiCard label="Total de contas" value={ativasTab.length} icon={Wallet2} />
            <KpiCard
              label="Total investido" icon={Wallet}
              value={invest.length ? <div className="space-y-0.5">{invest.map((i) => <div key={i.currency}>{formatMinor(i.total, i.currency)}</div>)}</div> : "—"}
            />
          </div>
          <FilterBar value={q} onChange={setQ} placeholder="Buscar por nome, ID ou apelido">
            <select aria-label="Status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todos os status</option>
              {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select aria-label="Moeda" className={selectClass} value={moeda} onChange={(e) => setMoeda(e.target.value)}>
              <option value="">Todas as moedas</option>
              {moedas.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select aria-label="Origem" className={selectClass} value={origem} onChange={(e) => setOrigem(e.target.value)}>
              <option value="">Todas as origens</option>
              {Object.entries(OWNERSHIP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </FilterBar>
          <DataTable id="contas" columns={colunas} rows={shown} rowKey={(r) => r.id} empty="Nenhuma conta encontrada." />
        </div>}
      </PageCard>
      <EditarApelido conta={editando} onClose={() => setEditando(null)} />
      <DetalhesConta conta={detalhe} onClose={() => setDetalhe(null)} />
      <AnunciosRejeitados conta={rejeitados} onClose={() => setRejeitados(null)} />
      <VerificarSetup conta={setup} onClose={() => setSetup(null)} />
      {dono && <FazerLimpeza conta={limpeza} onClose={() => setLimpeza(null)} />}
    </div>
  );
}
