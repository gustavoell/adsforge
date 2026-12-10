"use client";
import { AlertTriangle, DollarSign, RefreshCw, Search, Wallet2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import {
  FILTROS_AQUECIMENTO, matchesAquecimentoFilter, noPayment, OWNERSHIP_LABEL, spentByCurrency, STATUS_CONTA,
  type FiltroAquecimento, type StatusOperacionalKind,
} from "@/lib/contas";
import { formatMinor } from "@/lib/naming";
import { cn } from "@/lib/utils";
import { editarContas, sincronizarTodas } from "./actions";
import { ContaMenu, CopyId } from "./conta-menu";
import { ControleOperacionalModal, DetalhesConta, EditarApelido } from "./conta-modais";
import { FazerLimpeza, VerificarSetup } from "./ferramentas";
import { sincronizarConta, verificarSetup } from "./ferramentas-actions";
import { moedaInteira } from "./gasto";
import { baixarModeloApelidos, ImportarApelidos } from "./importar-apelidos";
import { LiberarPermissao } from "./permissao";
import { Select } from "@/components/app/select";
import { IconAlertTriangle, IconBuildingStore, IconCurrencyDollar, IconDownload, IconFilter } from "@/components/icons/tabler";
import { IconEdit } from "@/components/icons/tabler-campanhas";
import { IconShieldCheck } from "@/components/icons/tabler-conexoes";
import { IconFlame, IconMinus, IconTestPipe } from "@/components/icons/tabler-contas";
import { IconArchive } from "@/components/icons/tabler-perfis-bm";

export type ContaRow = {
  id: string; fbId: string; name: string; nickname: string | null; bm: string; ownership: "propria" | "cliente" | "indefinida";
  status: string | null; currency: string | null; timezone: string | null; fuso: string | null; spent: number | null; balance: number | null;
  paymentState: string | null; archived: boolean; lastSyncAt: string | null;
  spendToday: number | null; spendYesterday: number | null; // já filtrados: null quando a leitura não é de hoje no fuso da conta
  setupStatus: "ok" | "atencao" | "indeterminado" | null; setupCheckedAt: string | null; setupPages: number | null; setupPixels: number | null;
  testedAt: string | null; testedNote: string | null; warmedAt: string | null; warmedNote: string | null;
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

// badge da referência (Setup, Testada, Aquecida)
const badge = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0";
const MUTED = "bg-muted text-muted-foreground border-border";
const SETUP = {
  ok: { label: "Setup ok", tone: "bg-success/10 text-success border-success/20 dark:text-success", Icone: IconShieldCheck },
  atencao: { label: "Requer atenção", tone: "bg-warning/10 text-warning border-warning/20", Icone: IconAlertTriangle },
  indeterminado: { label: "Indeterminado", tone: MUTED, Icone: IconMinus },
};
const plural = (n: number | null, um: string, varios: string) => (n == null ? `— ${varios}` : `${n} ${n === 1 ? um : varios}`);

function SetupBadge({ r }: { r: ContaRow }) {
  const s = r.setupCheckedAt && r.setupStatus ? SETUP[r.setupStatus] : null;
  if (!s) return <span className={cn(badge, MUTED, "cursor-help")} title="Setup nunca verificado nesta conta" aria-label="Setup nunca verificado nesta conta"><IconMinus /> Não verificada</span>;
  const dica = `Verificado em ${new Date(r.setupCheckedAt!).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}\n${plural(r.setupPages, "página", "páginas")} · ${plural(r.setupPixels, "pixel", "pixels")}`;
  return <span className={cn(badge, s.tone, "cursor-help")} title={dica} aria-label={s.label}><s.Icone /> {s.label}</span>;
}

function StatusOperacionalBadge({ kind, at, note, canWrite, onClick }: {
  kind: StatusOperacionalKind; at: string | null; note: string | null; canWrite: boolean; onClick: () => void;
}) {
  const isTestada = kind === "testada";
  const Icone = isTestada ? IconTestPipe : IconFlame;
  const label = at ? (isTestada ? "Testada" : "Aquecida") : (isTestada ? "Não testada" : "Não aquecida");
  const tone = at
    ? (isTestada ? "bg-blue-500/10 text-blue-500 border-blue-500/20" : "bg-warning/10 text-warning border-warning/20")
    : MUTED;
  const dica = at
    ? `${label} em ${new Date(at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}${note ? `\n${note}` : ""}`
    : (isTestada ? "Conta ainda não marcada como testada" : "Conta ainda não marcada como aquecida");
  const content = <>{at ? <Icone /> : <IconMinus />} {label}</>;
  if (!canWrite) {
    return <span className={cn(badge, tone, "cursor-help")} title={dica} aria-label={label}>{content}</span>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={dica}
      aria-label={`${label} — editar`}
      className={cn(badge, tone, "cursor-pointer transition-opacity hover:opacity-80")}
    >
      {content}
    </button>
  );
}

export function ContasView({ rows, dono, canWrite = dono, limpezas }: { rows: ContaRow[]; dono: boolean; canWrite?: boolean; limpezas: LimpezaRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState("ativas");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [moeda, setMoeda] = useState("");
  const [aquecimento, setAquecimento] = useState<FiltroAquecimento>("");
  const [origem, setOrigem] = useState("");
  const [editando, setEditando] = useState<ContaRow | null>(null);
  const [detalhe, setDetalhe] = useState<ContaRow | null>(null);
  const [operacional, setOperacional] = useState<{ kind: StatusOperacionalKind; contas: ContaRow[] } | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [progresso, setProgresso] = useState<{ feitas: number; total: number } | null>(null);
  const [setup, setSetup] = useState<ContaRow | null>(null);
  const [limpeza, setLimpeza] = useState<ContaRow | null>(null);
  const [permissao, setPermissao] = useState<string[] | null>(null);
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
      (!status || r.status === status) && (!moeda || r.currency === moeda) &&
      matchesAquecimentoFilter(r, aquecimento) && (!origem || r.ownership === origem));
  }, [tab, q, status, moeda, aquecimento, origem, ativasTab, arquivadas]);
  const syncConta = (r: ContaRow) => startSync(async () => {
    setMsg(null);
    const res = await sincronizarConta(r.id);
    setMsg(res.ok ? { ok: true, text: `${r.nickname || r.name} sincronizada.` } : { ok: false, text: res.error });
    router.refresh();
  });
  const marcadas = rows.filter((r) => sel.includes(r.id));
  const emMassa = (patch: { archived?: boolean; ownership?: "propria" | "cliente" | "indefinida" }) => startSync(async () => {
    setMsg(null);
    const r = await editarContas({ ids: sel, ...patch });
    setMsg(r.ok ? { ok: true, text: r.msg } : { ok: false, text: r.error });
    if (r.ok) setSel([]);
    router.refresh();
  });
  // uma conta por vez: cada verificação consulta a Meta e grava o resultado na coluna Setup
  const verificarMarcadas = async () => {
    const ids = [...sel];
    let falhas = 0;
    setMsg(null);
    setProgresso({ feitas: 0, total: ids.length });
    for (let i = 0; i < ids.length; i++) {
      const r = await verificarSetup(ids[i]).catch(() => ({ ok: false as const }));
      if (!r.ok) falhas++;
      setProgresso({ feitas: i + 1, total: ids.length });
    }
    setProgresso(null);
    setMsg(falhas ? { ok: false, text: `${falhas} de ${ids.length} verificações falharam.` } : { ok: true, text: `Setup verificado em ${ids.length} ${ids.length === 1 ? "conta" : "contas"}.` });
    router.refresh();
  };
  // botão outline sm da referência (h-8, px-2.5 com ícone, gap-2)
  const outline = "h-8 gap-2 rounded-md px-2.5 text-sm [&_svg]:size-4";
  const barra = sel.length > 0 && (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-primary">{sel.length} selecionados</span>
        <Button variant="ghost" className="h-6 gap-1.5 rounded-md px-2 text-xs hover:bg-primary/20" onClick={() => setSel([])}>Limpar</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{sel.length} {sel.length === 1 ? "selecionada" : "selecionadas"}</span>
      <Button variant="outline" className={outline} onClick={() => baixarModeloApelidos(marcadas)}><IconDownload /> Exportar para preencher apelidos</Button>
      {canWrite && <>
        <Button variant="outline" className={outline} disabled={syncing} onClick={() => setOperacional({ kind: "testada", contas: marcadas })}><IconTestPipe className="text-blue-500" /> Testar selecionadas</Button>
        <Button variant="outline" className={outline} disabled={syncing} onClick={() => setOperacional({ kind: "aquecida", contas: marcadas })}><IconFlame className="text-warning" /> Aquecer selecionadas</Button>
      </>}
      <Button variant="outline" className={outline} disabled={!!progresso} onClick={() => void verificarMarcadas()}>
        <IconShieldCheck className="text-success" /> {progresso ? `Verificando ${progresso.feitas} de ${progresso.total}` : "Verificar setup das selecionadas"}
      </Button>
      {/* escreve acessos na Meta conta a conta: só o dono */}
      {dono && <Button variant="outline" className={outline} onClick={() => setPermissao([...sel])}><IconShieldCheck className="text-success" /> Liberar permissão em massa</Button>}
      {dono && <>
        <Button variant="outline" className={outline} disabled={syncing} onClick={() => emMassa({ archived: tab !== "arquivadas" })}><IconArchive /> {tab === "arquivadas" ? "Desarquivar selecionadas" : "Arquivar selecionadas"}</Button>
        {/* só no AdsForge (decisão do dono): origem das contas */}
        <Select aria-label="Marcar origem das selecionadas" value="" disabled={syncing} onChange={(e) => e.target.value && emMassa({ ownership: e.target.value as "propria" | "cliente" | "indefinida" })} className="h-8 w-[190px] rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30">
          <option value="">Marcar origem...</option>
          {Object.entries(OWNERSHIP_LABEL).map(([k, v]) => <option key={k} value={k}>Marcar como {v.toLowerCase()}</option>)}
        </Select>
      </>}
      </div>
    </div>
  );
  const invest = spentByCurrency(ativasTab.map((r) => ({ amount_spent: r.spent, currency: r.currency })));

  const colunas: Column<ContaRow>[] = [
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
    // ID sem o "act_", como na referência
    { id: "id", header: "ID da Conta", width: 180, sortable: true, sortValue: (r) => r.fbId, cell: (r) => <span className="inline-flex rounded-md bg-background px-2 py-1"><CopyId value={r.fbId.replace(/^act_/, "")} /></span> },
    {
      id: "apelido", header: "Apelido", width: 150, sortable: true, sortValue: (r) => r.nickname,
      cell: (r) => (
        <div className="flex items-center gap-2">
          {r.nickname ?? <span className="text-sm text-muted-foreground/40 italic">Sem apelido</span>}
          {dono && (
            <button
              type="button" aria-label="Editar apelido" title="Editar apelido" onClick={() => setEditando(r)}
              className="inline-flex size-6 items-center justify-center rounded-md opacity-0 transition-opacity hover:bg-muted group-hover/linha:opacity-100 focus-visible:opacity-100"
            ><IconEdit className="size-3" /></button>
          )}
        </div>
      ),
    },
    { id: "origem", header: "Origem", width: 150, sortable: true, sortValue: (r) => r.ownership, cell: (r) => <span className="inline-flex rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">{OWNERSHIP_LABEL[r.ownership]}</span> },
    {
      id: "status", header: "Status", width: 150, sortable: true, sortValue: (r) => r.status,
      cell: (r) => r.status ? <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CONTA[r.status]?.tone ?? "bg-muted"}`}>• {STATUS_CONTA[r.status]?.label ?? r.status}</span> : "—",
    },
    { id: "testada", header: "Testada", width: 150, sortable: true, sortValue: (r) => r.testedAt, cell: (r) => <div className="text-center"><StatusOperacionalBadge kind="testada" at={r.testedAt} note={r.testedNote} canWrite={canWrite} onClick={() => setOperacional({ kind: "testada", contas: [r] })} /></div> },
    { id: "aquecida", header: "Aquecida", width: 150, sortable: true, sortValue: (r) => r.warmedAt, cell: (r) => <div className="text-center"><StatusOperacionalBadge kind="aquecida" at={r.warmedAt} note={r.warmedNote} canWrite={canWrite} onClick={() => setOperacional({ kind: "aquecida", contas: [r] })} /></div> },
    { id: "setup", header: "Setup", width: 150, sortable: true, sortValue: (r) => (r.setupCheckedAt ? r.setupStatus : null), cell: (r) => <div className="text-center"><SetupBadge r={r} /></div> },
    { id: "moeda", header: "Moeda", width: 150, sortable: true, sortValue: (r) => r.currency, cell: (r) => r.currency ?? "—" },
    { id: "fuso", header: "Fuso", width: 150, sortable: true, sortValue: (r) => r.fuso, cell: (r) => <span title={r.timezone ?? undefined}>{r.fuso ?? "—"}</span> },
    { id: "gasto", header: "Gasto Total", width: 150, sortable: true, sortValue: (r) => r.spent, cell: (r) => <div className="text-center"><span className="font-medium tabular-nums">{moedaInteira(r.spent, r.currency)}</span></div> },
    { id: "hoje", header: "Gasto Hoje", width: 150, sortable: true, sortValue: (r) => r.spendToday, cell: (r) => <div className="text-center"><span className="font-medium tabular-nums">{moedaInteira(r.spendToday, r.currency)}</span></div> },
    { id: "ontem", header: "Gasto Ontem", width: 150, sortable: true, sortValue: (r) => r.spendYesterday, cell: (r) => <div className="text-center"><span className="font-medium tabular-nums">{moedaInteira(r.spendYesterday, r.currency)}</span></div> },
    // só no AdsForge (a referência não tem): fica fora da vista até ligar no menu Colunas
    { id: "saldo", header: "Saldo", width: 150, defaultVisible: false, sortable: true, sortValue: (r) => r.balance, cell: (r) => formatMinor(r.balance, r.currency) },
    { id: "sync", header: "Última Sync", width: 150, sortable: true, sortValue: (r) => r.lastSyncAt, cell: (r) => quando(r.lastSyncAt) },
    {
      id: "acoes", header: "", width: 150,
      cell: (r) => <ContaMenu id={r.id} dono={dono} canWrite={canWrite} onEdit={() => setEditando(r)} onDetails={() => setDetalhe(r)} onTestar={() => setOperacional({ kind: "testada", contas: [r] })} onAquecer={() => setOperacional({ kind: "aquecida", contas: [r] })} onSetup={() => setSetup(r)} onLimpeza={() => setLimpeza(r)} onSync={() => syncConta(r)} />,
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
    <div className="flex flex-1 flex-col">
      {/* faixas da referência: cabeçalho, abas, KPIs e filtros, cada uma com borda embaixo; a tabela encosta no cartão */}
      <section className="flex flex-1 flex-col overflow-x-hidden rounded-xl border border-border bg-card">
        <h1 className="sr-only">Contas de anúncio</h1>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-6 py-3">
          <p className="min-w-0 text-xs text-muted-foreground">{ativasTab.length} {ativasTab.length === 1 ? "conta" : "contas"} • {nAtivas} {nAtivas === 1 ? "ativa" : "ativas"}</p>
          {dono && (
            <div className="flex flex-wrap items-center gap-2">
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
        <div className="flex min-h-0 flex-1 flex-col gap-2">
        <div className="border-b border-border bg-muted/10 px-6 pt-3">
          <div role="tablist" className="inline-flex h-9 w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground">
            {abas.map((t) => (
              <button
                key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setSel([]); }}
                className={`inline-flex h-[calc(100%-1px)] items-center justify-center rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] ${tab === t.id ? "bg-background text-foreground shadow-sm dark:border-input dark:bg-input/30" : "hover:text-foreground"}`}
              >{t.label}</button>
            ))}
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          {tab === "limpezas" ? <div className="px-6 py-4"><DataTable id="contas-limpezas" columns={colLimpezas} rows={limpezas} rowKey={(l) => l.id} empty="Nenhuma limpeza realizada ainda" /></div> : <>
            <div className="space-y-4 border-b border-border bg-muted/20 px-6 py-4">
            {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}
            <div className="grid gap-4 md:grid-cols-2">
              <div className={kpi}>
                <span className={`${icone} bg-primary/15 text-primary`}><Wallet2 className="size-5" /></span>
                <div><div className="text-[14px] text-muted-foreground">Total de Contas</div><div className="text-2xl leading-8 font-bold tabular-nums">{ativasTab.length}</div></div>
              </div>
              <div className={kpi}>
                <span className={`${icone} bg-success/15 text-success`}><DollarSign className="size-5" /></span>
                <div><div className="text-[14px] text-muted-foreground">Total Investido</div><div className="text-2xl leading-8 font-bold tabular-nums">{invest.length ? invest.map((i) => <div key={i.currency}>{moedaInteira(i.total, i.currency)}</div>) : "—"}</div></div>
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
              <SelectBtn label="Moeda" w="w-[162px]" icon={<IconCurrencyDollar className="size-4" />} value={moeda} onChange={setMoeda}>
                <option value="">Todas moedas</option>
                {moedas.map((m) => <option key={m} value={m}>{m}</option>)}
              </SelectBtn>
              <SelectBtn label="Aquecimento" w="w-[185px]" icon={<IconFlame className="size-4 text-warning" />} value={aquecimento} onChange={(v) => setAquecimento(v as FiltroAquecimento)}>
                <option value="">Todas</option>
                {FILTROS_AQUECIMENTO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </SelectBtn>
              <SelectBtn label="Origem" w="w-[176px]" icon={<IconBuildingStore className="size-4" />} value={origem} onChange={setOrigem}>
                <option value="">Todas as origens</option>
                {Object.entries(OWNERSHIP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </SelectBtn>
            </div>
            <DataTable id="contas" bare columns={colunas} rows={shown} rowKey={(r) => r.id} selectable selected={sel} onSelectedChange={setSel} toolbar={barra} cartao={{ topo: ["conta", "acoes"], principal: "conta", campos: ["status", "gasto", "hoje"] }} empty={
              <span className="flex flex-col items-center gap-3 py-16 text-muted-foreground">{tab === "arquivadas" ? <IconArchive className="size-8 text-muted-foreground/50" /> : <IconBuildingStore className="size-8 text-muted-foreground/50" />}<span><span className="block text-[14px] font-medium">{tab === "arquivadas" ? "Nenhuma conta arquivada" : "Nenhuma conta de anúncio encontrada"}</span><span className="block text-[12px]">Tente ajustar os filtros ou criar um novo item</span></span></span>
            } />
          </>}
        </div>
        </div>
      </section>
      <EditarApelido conta={editando} onClose={() => setEditando(null)} />
      <DetalhesConta conta={detalhe} onClose={() => setDetalhe(null)} />
      {canWrite && <ControleOperacionalModal state={operacional} onClose={() => setOperacional(null)} onDone={(text) => { setMsg({ ok: true, text }); setSel([]); }} />}
      <VerificarSetup conta={setup} onClose={() => setSetup(null)} />
      {dono && <FazerLimpeza conta={limpeza} onClose={() => setLimpeza(null)} />}
      {dono && <LiberarPermissao ids={permissao} onClose={() => setPermissao(null)} />}
    </div>
  );
}
