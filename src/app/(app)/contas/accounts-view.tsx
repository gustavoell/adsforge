"use client";
import { AlertTriangle, DollarSign, RefreshCw, Search, Wallet2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import {
  WARMUP_FILTERS, matchesAccountWarmupFilter, noPayment, OWNERSHIP_LABEL, spentByCurrency, ACCOUNT_STATUS,
  type WarmupFilter, type OperationalStatusKind,
} from "@/lib/accounts";
import { formatMinor } from "@/lib/naming";
import { cn } from "@/lib/utils";
import { editAccounts, syncAllAccounts } from "./actions";
import { AccountMenu, CopyId } from "./account-menu";
import { OperationalControlModal, AccountDetails, EditNickname } from "./account-modals";
import { CleanupModal, SetupCheckModal } from "./tools";
import { syncAccount, checkSetup } from "./tools-actions";
import { wholeCurrency } from "./spend";
import { downloadNicknameTemplate, ImportNicknames } from "./import-nicknames";
import { GrantPermission } from "./permission";
import { Select } from "@/components/app/select";
import { IconAlertTriangle, IconBuildingStore, IconCurrencyDollar, IconDownload, IconFilter } from "@/components/icons/tabler";
import { IconEdit } from "@/components/icons/tabler-campaigns";
import { IconShieldCheck } from "@/components/icons/tabler-connections";
import { IconFlame, IconMinus, IconTestPipe } from "@/components/icons/tabler-accounts";
import { IconArchive } from "@/components/icons/tabler-profiles-bm";

export type AdAccountRow = {
  id: string; fbId: string; name: string; nickname: string | null; bm: string; ownership: "propria" | "cliente" | "indefinida";
  status: string | null; currency: string | null; timezone: string | null; utcOffset: string | null; spent: number | null; balance: number | null;
  paymentState: string | null; archived: boolean; lastSyncAt: string | null;
  spendToday: number | null; spendYesterday: number | null; // already filtered: null when the read is not from today in the account's time zone
  setupStatus: "ok" | "atencao" | "indeterminado" | null; setupCheckedAt: string | null; setupPages: number | null; setupPixels: number | null;
  testedAt: string | null; testedNote: string | null; warmedAt: string | null; warmedNote: string | null;
};

// Meta account status, one per code, in the order of the reference panel (value stored by the sync → label)
const STATUS_OPTS = Object.entries(ACCOUNT_STATUS).filter(([v]) => v !== "sumiu").map(([v, s]) => [v, s.label] as const);

export type CleanupRow = { id: string; createdAt: string; accountId: string | null; actor: string; action: string; total: number; done: number; skipped: number; errors: number };

function SelectBtn({ label, w, icon, value, onChange, children }: { label: string; w: string; icon: ReactNode; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className={`relative ${w}`}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40">{children}</Select>
    </label>
  );
}

const when = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR") : "nunca");

// reference badge (Setup, Testada, Aquecida)
const badge = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0";
const MUTED = "bg-muted text-muted-foreground border-border";
const SETUP = {
  ok: { label: "Setup ok", tone: "bg-success/10 text-success border-success/20 dark:text-success", Icon: IconShieldCheck },
  atencao: { label: "Requer atenção", tone: "bg-warning/10 text-warning border-warning/20", Icon: IconAlertTriangle },
  indeterminado: { label: "Indeterminado", tone: MUTED, Icon: IconMinus },
};
const plural = (n: number | null, one: string, many: string) => (n == null ? `— ${many}` : `${n} ${n === 1 ? one : many}`);

function SetupBadge({ r }: { r: AdAccountRow }) {
  const s = r.setupCheckedAt && r.setupStatus ? SETUP[r.setupStatus] : null;
  if (!s) return <span className={cn(badge, MUTED, "cursor-help")} title="Setup nunca verificado nesta conta" aria-label="Setup nunca verificado nesta conta"><IconMinus /> Não verificada</span>;
  const hint = `Verificado em ${new Date(r.setupCheckedAt!).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}\n${plural(r.setupPages, "página", "páginas")} · ${plural(r.setupPixels, "pixel", "pixels")}`;
  return <span className={cn(badge, s.tone, "cursor-help")} title={hint} aria-label={s.label}><s.Icon /> {s.label}</span>;
}

function OperationalStatusBadge({ kind, at, note, canWrite, onClick }: {
  kind: OperationalStatusKind; at: string | null; note: string | null; canWrite: boolean; onClick: () => void;
}) {
  const isTested = kind === "testada";
  const Icon = isTested ? IconTestPipe : IconFlame;
  const label = at ? (isTested ? "Testada" : "Aquecida") : (isTested ? "Não testada" : "Não aquecida");
  const tone = at
    ? (isTested ? "bg-blue-500/10 text-blue-500 border-blue-500/20" : "bg-warning/10 text-warning border-warning/20")
    : MUTED;
  const hint = at
    ? `${label} em ${new Date(at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}${note ? `\n${note}` : ""}`
    : (isTested ? "Conta ainda não marcada como testada" : "Conta ainda não marcada como aquecida");
  const content = <>{at ? <Icon /> : <IconMinus />} {label}</>;
  if (!canWrite) {
    return <span className={cn(badge, tone, "cursor-help")} title={hint} aria-label={label}>{content}</span>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint}
      aria-label={`${label} — editar`}
      className={cn(badge, tone, "cursor-pointer transition-opacity hover:opacity-80")}
    >
      {content}
    </button>
  );
}

export function AccountsView({ rows, isOwner: isOwner, canWrite = isOwner, cleanups: cleanups }: { rows: AdAccountRow[]; isOwner: boolean; canWrite?: boolean; cleanups: CleanupRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState("ativas");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [currency, setCurrency] = useState("");
  const [warmup, setWarmup] = useState<WarmupFilter>("");
  const [origin, setOrigin] = useState("");
  const [editing, setEditing] = useState<AdAccountRow | null>(null);
  const [detail, setDetail] = useState<AdAccountRow | null>(null);
  const [operational, setOperational] = useState<{ kind: OperationalStatusKind; accounts: AdAccountRow[] } | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [setup, setSetup] = useState<AdAccountRow | null>(null);
  const [cleanup, setCleanup] = useState<AdAccountRow | null>(null);
  const [permission, setPermission] = useState<string[] | null>(null);
  const [syncing, startSync] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const activeTab = useMemo(() => rows.filter((r) => !r.archived), [rows]);
  const archived = useMemo(() => rows.filter((r) => r.archived), [rows]);
  const statuses = [...new Set(rows.map((r) => r.status).filter(Boolean))] as string[];
  const currencies = [...new Set(rows.map((r) => r.currency).filter(Boolean))] as string[];
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (tab === "arquivadas" ? archived : activeTab).filter((r) =>
      (!t || `${r.name} ${r.fbId} ${r.nickname ?? ""}`.toLowerCase().includes(t)) &&
      (!status || r.status === status) && (!currency || r.currency === currency) &&
      matchesAccountWarmupFilter(r, warmup) && (!origin || r.ownership === origin));
  }, [tab, q, status, currency, warmup, origin, activeTab, archived]);
  const syncAccountRow = (r: AdAccountRow) => startSync(async () => {
    setMsg(null);
    const res = await syncAccount(r.id);
    setMsg(res.ok ? { ok: true, text: `${r.nickname || r.name} sincronizada.` } : { ok: false, text: res.error });
    router.refresh();
  });
  const checked = rows.filter((r) => sel.includes(r.id));
  const bulk = (patch: { archived?: boolean; ownership?: "propria" | "cliente" | "indefinida" }) => startSync(async () => {
    setMsg(null);
    const r = await editAccounts({ ids: sel, ...patch });
    setMsg(r.ok ? { ok: true, text: r.msg } : { ok: false, text: r.error });
    if (r.ok) setSel([]);
    router.refresh();
  });
  // one account at a time: each check queries Meta and stores the result in the Setup column
  const checkSelected = async () => {
    const ids = [...sel];
    let failures = 0;
    setMsg(null);
    setProgress({ done: 0, total: ids.length });
    for (let i = 0; i < ids.length; i++) {
      const r = await checkSetup(ids[i]).catch(() => ({ ok: false as const }));
      if (!r.ok) failures++;
      setProgress({ done: i + 1, total: ids.length });
    }
    setProgress(null);
    setMsg(failures ? { ok: false, text: `${failures} de ${ids.length} verificações falharam.` } : { ok: true, text: `Setup verificado em ${ids.length} ${ids.length === 1 ? "conta" : "contas"}.` });
    router.refresh();
  };
  // reference outline sm button (h-8, px-2.5 with icon, gap-2)
  const outline = "h-8 gap-2 rounded-md px-2.5 text-sm [&_svg]:size-4";
  const bar = sel.length > 0 && (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-primary">{sel.length} selecionados</span>
        <Button variant="ghost" className="h-6 gap-1.5 rounded-md px-2 text-xs hover:bg-primary/20" onClick={() => setSel([])}>Limpar</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{sel.length} {sel.length === 1 ? "selecionada" : "selecionadas"}</span>
      <Button variant="outline" className={outline} onClick={() => downloadNicknameTemplate(checked)}><IconDownload /> Exportar para preencher apelidos</Button>
      {canWrite && <>
        <Button variant="outline" className={outline} disabled={syncing} onClick={() => setOperational({ kind: "testada", accounts: checked })}><IconTestPipe className="text-blue-500" /> Testar selecionadas</Button>
        <Button variant="outline" className={outline} disabled={syncing} onClick={() => setOperational({ kind: "aquecida", accounts: checked })}><IconFlame className="text-warning" /> Aquecer selecionadas</Button>
      </>}
      <Button variant="outline" className={outline} disabled={!!progress} onClick={() => void checkSelected()}>
        <IconShieldCheck className="text-success" /> {progress ? `Verificando ${progress.done} de ${progress.total}` : "Verificar setup das selecionadas"}
      </Button>
      {/* writes access grants on Meta account by account: owner only */}
      {isOwner && <Button variant="outline" className={outline} onClick={() => setPermission([...sel])}><IconShieldCheck className="text-success" /> Liberar permissão em massa</Button>}
      {isOwner && <>
        <Button variant="outline" className={outline} disabled={syncing} onClick={() => bulk({ archived: tab !== "arquivadas" })}><IconArchive /> {tab === "arquivadas" ? "Desarquivar selecionadas" : "Arquivar selecionadas"}</Button>
        {/* AdsForge only (owner's decision): origin of the accounts */}
        <Select aria-label="Marcar origem das selecionadas" value="" disabled={syncing} onChange={(e) => e.target.value && bulk({ ownership: e.target.value as "propria" | "cliente" | "indefinida" })} className="h-8 w-[190px] rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30">
          <option value="">Marcar origem...</option>
          {Object.entries(OWNERSHIP_LABEL).map(([k, v]) => <option key={k} value={k}>Marcar como {v.toLowerCase()}</option>)}
        </Select>
      </>}
      </div>
    </div>
  );
  const invest = spentByCurrency(activeTab.map((r) => ({ amount_spent: r.spent, currency: r.currency })));

  const columns: Column<AdAccountRow>[] = [
    {
      id: "conta", header: "Conta", width: 192, sortable: true, sortValue: (r) => r.nickname || r.name,
      cell: (r) => (
        <div className="py-1.5">
          <div className="flex items-center gap-1.5 font-semibold">
            {r.name}
            {noPayment(r.paymentState, r.lastSyncAt) && <span title="Sem forma de pagamento verificada" className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-1.5 py-0.5 text-[11px] text-warning"><AlertTriangle className="size-3" /> Pagamento não verificado</span>}
          </div>
          <div className="text-[11px] text-muted-foreground">{r.bm || "Sem BM"}</div>
        </div>
      ),
    },
    // ID without the "act_", as in the reference
    { id: "id", header: "ID da Conta", width: 180, sortable: true, sortValue: (r) => r.fbId, cell: (r) => <span className="inline-flex rounded-md bg-background px-2 py-1"><CopyId value={r.fbId.replace(/^act_/, "")} /></span> },
    {
      id: "apelido", header: "Apelido", width: 150, sortable: true, sortValue: (r) => r.nickname,
      cell: (r) => (
        <div className="flex items-center gap-2">
          {r.nickname ?? <span className="text-sm text-muted-foreground/40 italic">Sem apelido</span>}
          {isOwner && (
            <button
              type="button" aria-label="Editar apelido" title="Editar apelido" onClick={() => setEditing(r)}
              className="inline-flex size-6 items-center justify-center rounded-md opacity-0 transition-opacity hover:bg-muted group-hover/linha:opacity-100 focus-visible:opacity-100"
            ><IconEdit className="size-3" /></button>
          )}
        </div>
      ),
    },
    { id: "origem", header: "Origem", width: 150, sortable: true, sortValue: (r) => r.ownership, cell: (r) => <span className="inline-flex rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">{OWNERSHIP_LABEL[r.ownership]}</span> },
    {
      id: "status", header: "Status", width: 150, sortable: true, sortValue: (r) => r.status,
      cell: (r) => r.status ? <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ACCOUNT_STATUS[r.status]?.tone ?? "bg-muted"}`}>• {ACCOUNT_STATUS[r.status]?.label ?? r.status}</span> : "—",
    },
    { id: "testada", header: "Testada", width: 150, sortable: true, sortValue: (r) => r.testedAt, cell: (r) => <div className="text-center"><OperationalStatusBadge kind="testada" at={r.testedAt} note={r.testedNote} canWrite={canWrite} onClick={() => setOperational({ kind: "testada", accounts: [r] })} /></div> },
    { id: "aquecida", header: "Aquecida", width: 150, sortable: true, sortValue: (r) => r.warmedAt, cell: (r) => <div className="text-center"><OperationalStatusBadge kind="aquecida" at={r.warmedAt} note={r.warmedNote} canWrite={canWrite} onClick={() => setOperational({ kind: "aquecida", accounts: [r] })} /></div> },
    { id: "setup", header: "Setup", width: 150, sortable: true, sortValue: (r) => (r.setupCheckedAt ? r.setupStatus : null), cell: (r) => <div className="text-center"><SetupBadge r={r} /></div> },
    { id: "moeda", header: "Moeda", width: 150, sortable: true, sortValue: (r) => r.currency, cell: (r) => r.currency ?? "—" },
    { id: "fuso", header: "Fuso", width: 150, sortable: true, sortValue: (r) => r.utcOffset, cell: (r) => <span title={r.timezone ?? undefined}>{r.utcOffset ?? "—"}</span> },
    { id: "gasto", header: "Gasto Total", width: 150, sortable: true, sortValue: (r) => r.spent, cell: (r) => <div className="text-center"><span className="font-medium tabular-nums">{wholeCurrency(r.spent, r.currency)}</span></div> },
    { id: "hoje", header: "Gasto Hoje", width: 150, sortable: true, sortValue: (r) => r.spendToday, cell: (r) => <div className="text-center"><span className="font-medium tabular-nums">{wholeCurrency(r.spendToday, r.currency)}</span></div> },
    { id: "ontem", header: "Gasto Ontem", width: 150, sortable: true, sortValue: (r) => r.spendYesterday, cell: (r) => <div className="text-center"><span className="font-medium tabular-nums">{wholeCurrency(r.spendYesterday, r.currency)}</span></div> },
    // AdsForge only (the reference does not have it): hidden until enabled in the Columns menu
    { id: "saldo", header: "Saldo", width: 150, defaultVisible: false, sortable: true, sortValue: (r) => r.balance, cell: (r) => formatMinor(r.balance, r.currency) },
    { id: "sync", header: "Última Sync", width: 150, sortable: true, sortValue: (r) => r.lastSyncAt, cell: (r) => when(r.lastSyncAt) },
    {
      id: "acoes", header: "", width: 150,
      cell: (r) => <AccountMenu id={r.id} isOwner={isOwner} canWrite={canWrite} onEdit={() => setEditing(r)} onDetails={() => setDetail(r)} onTest={() => setOperational({ kind: "testada", accounts: [r] })} onWarmup={() => setOperational({ kind: "aquecida", accounts: [r] })} onSetup={() => setSetup(r)} onCleanup={() => setCleanup(r)} onSync={() => syncAccountRow(r)} />,
    },
  ];

  const accountName = (id: string | null) => { const c = rows.find((r) => r.id === id); return c ? c.nickname || c.name : "—"; };
  const cleanupCol: Column<CleanupRow>[] = [
    { id: "data", header: "Data", sortable: true, sortValue: (l) => l.createdAt, cell: (l) => when(l.createdAt) },
    { id: "conta", header: "Conta", sortable: true, sortValue: (l) => accountName(l.accountId), cell: (l) => accountName(l.accountId) },
    { id: "quem", header: "Quem", sortable: true, sortValue: (l) => l.actor, cell: (l) => l.actor },
    { id: "acao", header: "Ação", sortable: true, sortValue: (l) => l.action, cell: (l) => (l.action === "excluir" ? "Excluir" : "Arquivar") },
    { id: "total", header: "Selecionadas", sortable: true, sortValue: (l) => l.total, cell: (l) => l.total },
    { id: "feitas", header: "Feitas", sortable: true, sortValue: (l) => l.done, cell: (l) => l.done },
    { id: "puladas", header: "Puladas", sortable: true, sortValue: (l) => l.skipped, cell: (l) => l.skipped },
    { id: "erros", header: "Erros", sortable: true, sortValue: (l) => l.errors, cell: (l) => l.errors },
  ];

  const nActive = activeTab.filter((r) => r.status === "ativa").length;
  const tabs = [{ id: "ativas", label: "Contas" }, ...(isOwner ? [{ id: "limpezas", label: "Limpezas" }] : []), { id: "arquivadas", label: "Arquivadas" }];
  const kpi = "flex h-[86px] items-center gap-4 rounded-[14px] border border-border bg-background px-5";
  const icon = "flex size-11 shrink-0 items-center justify-center rounded-[10px]";

  return (
    <div className="flex flex-1 flex-col">
      {/* reference bands: header, tabs, KPIs and filters, each with a bottom border; the table touches the card */}
      <section className="flex flex-1 flex-col overflow-x-hidden rounded-xl border border-border bg-card">
        <h1 className="sr-only">Contas de anúncio</h1>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-6 py-3">
          <p className="min-w-0 text-xs text-muted-foreground">{activeTab.length} {activeTab.length === 1 ? "conta" : "contas"} • {nActive} {nActive === 1 ? "ativa" : "ativas"}</p>
          {isOwner && (
            <div className="flex flex-wrap items-center gap-2">
              <ImportNicknames accounts={rows} />
              <Button
                variant="ghost" size="icon" aria-label="Sincronizar contas" title="Sincronizar contas" disabled={syncing}
                onClick={() => startSync(async () => { setMsg(null); const r = await syncAllAccounts(); setMsg({ ok: r.ok, text: r.ok ? r.msg : r.error }); router.refresh(); })}
              ><RefreshCw className={syncing ? "animate-spin" : ""} /></Button>
              <Link href="/conexoes" className="inline-flex h-9 w-[165px] items-center justify-center gap-1.5 rounded-[8px] bg-primary text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary/80">
                Conectar Facebook
              </Link>
            </div>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-2">
        <div className="border-b border-border bg-muted/10 px-6 pt-3">
          <div role="tablist" className="inline-flex h-9 w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground">
            {tabs.map((t) => (
              <button
                key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setSel([]); }}
                className={`inline-flex h-[calc(100%-1px)] items-center justify-center rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] ${tab === t.id ? "bg-background text-foreground shadow-sm dark:border-input dark:bg-input/30" : "hover:text-foreground"}`}
              >{t.label}</button>
            ))}
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          {tab === "limpezas" ? <div className="px-6 py-4"><DataTable id="contas-limpezas" columns={cleanupCol} rows={cleanups} rowKey={(l) => l.id} empty="Nenhuma limpeza realizada ainda" /></div> : <>
            <div className="space-y-4 border-b border-border bg-muted/20 px-6 py-4">
            {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}
            <div className="grid gap-4 md:grid-cols-2">
              <div className={kpi}>
                <span className={`${icon} bg-primary/15 text-primary`}><Wallet2 className="size-5" /></span>
                <div><div className="text-[14px] text-muted-foreground">Total de Contas</div><div className="text-2xl leading-8 font-bold tabular-nums">{activeTab.length}</div></div>
              </div>
              <div className={kpi}>
                <span className={`${icon} bg-success/15 text-success`}><DollarSign className="size-5" /></span>
                <div><div className="text-[14px] text-muted-foreground">Total Investido</div><div className="text-2xl leading-8 font-bold tabular-nums">{invest.length ? invest.map((i) => <div key={i.currency}>{wholeCurrency(i.total, i.currency)}</div>) : "—"}</div></div>
              </div>
            </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-b border-border bg-muted/10 px-6 py-3">
              <label className="relative min-w-[200px] flex-1 sm:max-w-[260px] md:max-w-[300px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
                <input
                  type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, ID ou apelido..." aria-label="Buscar por nome, ID ou apelido"
                  className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none transition-colors placeholder:text-subtle-foreground hover:border-foreground/15 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                />
              </label>
              <SelectBtn label="Status" w="w-[180px]" icon={<IconFilter className="size-4" />} value={status} onChange={setStatus}>
                <option value="">Todos os status</option>
                {STATUS_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                {statuses.filter((s) => !STATUS_OPTS.some(([v]) => v === s)).map((s) => <option key={s} value={s}>{s}</option>)}
              </SelectBtn>
              <SelectBtn label="Moeda" w="w-[162px]" icon={<IconCurrencyDollar className="size-4" />} value={currency} onChange={setCurrency}>
                <option value="">Todas moedas</option>
                {currencies.map((m) => <option key={m} value={m}>{m}</option>)}
              </SelectBtn>
              <SelectBtn label="Aquecimento" w="w-[185px]" icon={<IconFlame className="size-4 text-warning" />} value={warmup} onChange={(v) => setWarmup(v as WarmupFilter)}>
                <option value="">Todas</option>
                {WARMUP_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </SelectBtn>
              <SelectBtn label="Origem" w="w-[176px]" icon={<IconBuildingStore className="size-4" />} value={origin} onChange={setOrigin}>
                <option value="">Todas as origens</option>
                {Object.entries(OWNERSHIP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </SelectBtn>
            </div>
            <DataTable id="contas" bare columns={columns} rows={shown} rowKey={(r) => r.id} selectable selected={sel} onSelectedChange={setSel} toolbar={bar} mobileCard={{ top: ["conta", "acoes"], primary: "conta", fields: ["status", "gasto", "hoje"] }} empty={
              <span className="flex flex-col items-center gap-3 py-16 text-muted-foreground">{tab === "arquivadas" ? <IconArchive className="size-8 text-muted-foreground/50" /> : <IconBuildingStore className="size-8 text-muted-foreground/50" />}<span><span className="block text-[14px] font-medium">{tab === "arquivadas" ? "Nenhuma conta arquivada" : "Nenhuma conta de anúncio encontrada"}</span><span className="block text-[12px]">Tente ajustar os filtros ou criar um novo item</span></span></span>
            } />
          </>}
        </div>
        </div>
      </section>
      <EditNickname account={editing} onClose={() => setEditing(null)} />
      <AccountDetails account={detail} onClose={() => setDetail(null)} />
      {canWrite && <OperationalControlModal state={operational} onClose={() => setOperational(null)} onDone={(text) => { setMsg({ ok: true, text }); setSel([]); }} />}
      <SetupCheckModal account={setup} onClose={() => setSetup(null)} />
      {isOwner && <CleanupModal account={cleanup} onClose={() => setCleanup(null)} />}
      {isOwner && <GrantPermission ids={permission} onClose={() => setPermission(null)} />}
    </div>
  );
}
