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
import { editarConta, sincronizarTodas } from "./actions";
import { ImportarApelidos } from "./importar-apelidos";

export type ContaRow = {
  id: string; fbId: string; name: string; nickname: string | null; bm: string; ownership: "propria" | "cliente" | "indefinida";
  status: string | null; currency: string | null; timezone: string | null; spent: number | null; balance: number | null;
  paymentState: string | null; archived: boolean; lastSyncAt: string | null;
};

const quando = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR") : "nunca");
const field = "h-8 w-32 rounded-lg border border-white/8 bg-background px-2 text-sm";

export function ContasView({ rows, dono }: { rows: ContaRow[]; dono: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState("ativas");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [moeda, setMoeda] = useState("");
  const [origem, setOrigem] = useState("");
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
    { id: "id", header: "ID", sortable: true, sortValue: (r) => r.fbId, cell: (r) => <span className="font-mono text-xs">{r.fbId}</span> },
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
    ...(dono ? [{
      id: "acoes", header: "Ações",
      cell: (r: ContaRow) => (
        <div className="flex flex-wrap items-center gap-2">
          <form action={editarConta} className="flex gap-1">
            <input type="hidden" name="id" value={r.id} />
            <input name="nickname" defaultValue={r.nickname ?? ""} placeholder="Apelido" maxLength={80} aria-label={`Apelido de ${r.name}`} className={field} />
            <Button type="submit" variant="outline" size="sm">Salvar</Button>
          </form>
          <form action={editarConta}>
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="archived" value={String(!r.archived)} />
            <Button type="submit" variant="outline" size="sm">{r.archived ? "Desarquivar" : "Arquivar"}</Button>
          </form>
          <form action={editarConta}>
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="ownership" value={r.ownership === "propria" ? "cliente" : "propria"} />
            <Button type="submit" variant="outline" size="sm">Marcar {r.ownership === "propria" ? "cliente" : "própria"}</Button>
          </form>
        </div>
      ),
    } satisfies Column<ContaRow>] : []),
  ];

  return (
    <div className="max-w-7xl space-y-4">
      <PageCard
        icon={Wallet} title="Contas de anúncio"
        subtitle={`${ativasTab.length} ${ativasTab.length === 1 ? "conta" : "contas"} • ${ativasTab.filter((r) => r.status === "ativa").length} ${ativasTab.filter((r) => r.status === "ativa").length === 1 ? "ativa" : "ativas"}`}
        tabs={[{ id: "ativas", label: "Contas", count: ativasTab.length }, { id: "arquivadas", label: "Arquivadas", count: arquivadas.length }]} tab={tab} onTab={setTab}
        actions={dono && <>
          <ImportarApelidos />
          <Button
            variant="outline" disabled={syncing}
            onClick={() => startSync(async () => { setMsg(null); const r = await sincronizarTodas(); setMsg({ ok: r.ok, text: r.ok ? r.msg : r.error }); router.refresh(); })}
          ><RefreshCw className={syncing ? "animate-spin" : ""} /> Sincronizar</Button>
        </>}
      >
        <div className="space-y-4">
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
        </div>
      </PageCard>
    </div>
  );
}
