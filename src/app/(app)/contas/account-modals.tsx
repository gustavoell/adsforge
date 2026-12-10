"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { IconChartBar, IconClick, IconCurrencyDollar, IconExternalLink, IconEye, IconRefresh, IconTargetArrow } from "@/components/icons/tabler";
import { IconShieldCheck } from "@/components/icons/tabler-connections";
import { IconChartHistogram, IconFlame, IconTestPipe } from "@/components/icons/tabler-accounts";
import { Button } from "@/components/ui/button";
import { MAX_OPERATIONAL_NOTE, type ControlledTestObjective, type OperationalStatusKind } from "@/lib/accounts";
import type { DayPoint } from "@/lib/metrics";
import { cn } from "@/lib/utils";
import { updateAccountsOperationalStatus, editAccount, enqueueAccountTestCampaign, verifyAndRecordAccountTests } from "./actions";
import { accountPerformance } from "./performance-actions";
import { accountMetrics, accountVolume } from "./tools-actions";
import type { AdAccountRow } from "./accounts-view";
import { compactNumber } from "./spend";
import { Volume } from "./volume";

export function EditNickname({ account: account, onClose }: { account: AdAccountRow | null; onClose: () => void }) {
  const [busy, start] = useTransition();
  const [val, setVal] = useState<{ id: string; v: string } | null>(null);
  const v = val && val.id === account?.id ? val.v : account?.nickname ?? "";
  return (
    <Modal
      open={!!account} onClose={onClose} title="Editar apelido" className="max-w-md" finishLabel="Salvar" busy={busy}
      onFinish={() => start(async () => { const fd = new FormData(); fd.set("id", account!.id); fd.set("nickname", v); await editAccount(fd); setVal(null); onClose(); })}
    >
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">{account?.name}</span>
        <input data-autofocus value={v} maxLength={80} placeholder="Apelido" onChange={(e) => setVal({ id: account!.id, v: e.target.value })} className="h-9 w-full rounded-lg border border-foreground/8 bg-secondary px-3" />
      </label>
    </Modal>
  );
}

type Loaded<T> = { id: string; n: number | string; r: T } | null;

// reads on open (and on "Tentar novamente"); switching accounts discards the previous read
function useLoad<T>(id: string | null, n: number | string, load: (id: string) => Promise<T>) {
  const [res, setRes] = useState<Loaded<T>>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    void load(id).then((r) => { if (alive) setRes({ id, n, r }); });
    return () => { alive = false; };
  }, [id, n, load]);
  return res && res.id === id && res.n === n ? res.r : null;
}

const PERFORMANCE_DAYS = [7, 14, 30] as const;
type PerformanceDays = (typeof PERFORMANCE_DAYS)[number];
type DailyMetric = Exclude<keyof DayPoint, "dia">;
const shortDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

function Performance({ accountId, formatCurrency }: { accountId: string; formatCurrency: (n: number) => string }) {
  const [days, setDays] = useState<PerformanceDays>(30);
  const [metric, setMetric] = useState<DailyMetric>("investimento");
  const [attempt, setAttempt] = useState(0);
  // a network/deploy failure rejects the promise; without the catch the skeleton would be stuck, with no "Tentar novamente"
  const load = useCallback((id: string) => accountPerformance(id, days).catch(() => ({ ok: false as const, error: "Falha ao carregar." })), [days]);
  const d = useLoad(accountId, `${days}:${attempt}`, load);
  const metrics: [DailyMetric, string][] = [
    ["investimento", "Investimento"], ["impressoes", "Impressões"], ["cliques", "Cliques"],
    ...(d?.ok && d.result ? [["resultados", d.result] as [DailyMetric, string]] : []),
  ];
  const current = metrics.find(([k]) => k === metric) ?? metrics[0];
  const value = (n: number) => (current[0] === "investimento" ? formatCurrency(n) : n.toLocaleString("pt-BR"));
  const empty = d?.ok && d.points.every((p) => !p.investimento && !p.impressoes && !p.cliques && !p.resultados);
  const box = "flex h-56 flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border text-center text-sm text-muted-foreground";
  return (
    <div className="flex flex-col gap-6 rounded-xl border border-border bg-card py-6">
      <div className="grid grid-cols-[1fr_auto] items-start gap-2 px-6">
        <h3 className="text-sm font-semibold">Performance ao Longo do Tempo</h3>
        <Select aria-label="Período do gráfico" value={days} onChange={(e) => setDays(Number(e.target.value) as PerformanceDays)} className="row-span-2 h-8 w-36 rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30">
          {PERFORMANCE_DAYS.map((n) => <option key={n} value={n}>Últimos {n} dias</option>)}
        </Select>
        <p className="text-xs text-muted-foreground">Visualize a evolução das suas métricas nos últimos {days} dias</p>
      </div>
      <div className="space-y-3 px-6">
        {!d ? <div className="h-56 animate-pulse rounded bg-muted/40" /> : !d.ok ? (
          <div role="alert" className={box}>
            <p>Não foi possível carregar o gráfico: {d.error}</p>
            <Button variant="outline" className="h-8 px-3 text-sm" onClick={() => setAttempt((n) => n + 1)}><IconRefresh className="mr-2 size-4" /> Tentar novamente</Button>
          </div>
        ) : empty ? (
          <div className={box}>Sem atividade no período</div>
        ) : (<>
          <div role="tablist" className="flex flex-wrap gap-1">
            {metrics.map(([k, l]) => (
              <button
                key={k} role="tab" type="button" aria-selected={current[0] === k} onClick={() => setMetric(k)}
                className={cn("h-7 rounded-md px-2.5 text-xs font-medium transition-colors", current[0] === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
              >{l}</button>
            ))}
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.points} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="grad-desempenho" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-chart-1)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--color-chart-1)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.5} />
                <XAxis dataKey="dia" tickFormatter={shortDay} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
                <YAxis width={48} tickFormatter={(v: number) => compactNumber(v)} allowDecimals={current[0] === "investimento"} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                <Tooltip labelFormatter={(l) => shortDay(String(l))} formatter={(v) => [value(Number(v)), current[1]]} />
                <Area type="monotone" dataKey={current[0]} name={current[1]} stroke="var(--color-chart-1)" strokeWidth={2} fill="url(#grad-desempenho)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>)}
      </div>
    </div>
  );
}

export function AccountDetails({ account: account, onClose }: { account: AdAccountRow | null; onClose: () => void }) {
  const [tab, setTab] = useState<"m" | "v">("m");
  const [attempt, setAttempt] = useState(0);
  const c = account;
  const m = useLoad(c?.id ?? null, attempt, accountMetrics);
  const vol = useLoad(c?.id ?? null, 0, accountVolume);
  const close = () => { setTab("m"); onClose(); };
  const currency = (n: number) => {
    try { return n.toLocaleString("pt-BR", { style: "currency", currency: c?.currency ?? "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }); } catch { return n.toFixed(2); }
  };
  // reference card (card py-6 > p-3): icon on top, label and value below
  const card = (Icon: typeof IconEye, label: string, value: string) => (
    <div className="flex flex-col gap-6 rounded-xl border border-border bg-card py-6">
      <div className="p-3">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10"><Icon className="size-4 text-primary" /></div>
        <div className="mt-2"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-0.5 text-xl font-bold tracking-tight">{value}</p></div>
      </div>
    </div>
  );
  const box = "rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground";
  const empty = m?.ok && !m.m.impressions && !m.m.clicks && !m.m.reach && !m.m.spend;
  const pulse = (cols: string) => <div className={cn("grid gap-3", cols)}>{[0, 1, 2, 3].map((i) => <div key={i} className="h-40 animate-pulse rounded bg-muted/40" />)}</div>;
  return (
    <Modal open={!!c} onClose={close} title="Detalhes da conta" className="sm:max-w-3xl" bare finishLabel="Fechar" onFinish={close}
      // reference footer: the link sits to the left of Close, on the same line
      footer={c && (
        <Link href={`/contas/${c.id}/historico-volume`} onClick={close} className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-sm font-medium whitespace-nowrap shadow-xs hover:bg-muted sm:w-auto dark:border-input dark:bg-input/30 dark:hover:bg-input/50">
          <IconExternalLink className="size-3.5" /> Abrir página de volume
        </Link>
      )}>
      <div className="space-y-4">
        <p className="-mt-2 text-sm text-muted-foreground">{c?.nickname || c?.name}: Métricas de performance e histórico de volume em um só lugar.</p>
        <div role="tablist" className="grid h-9 w-full grid-cols-2 rounded-lg bg-muted p-[3px]">
          {([["m", "Métricas", IconChartBar], ["v", "Histórico de volume", IconChartHistogram]] as const).map(([id, l, Icon]) => (
            <button
              key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn("inline-flex items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors", tab === id ? "bg-background text-foreground shadow-sm dark:bg-input/30" : "text-muted-foreground hover:text-foreground")}
            ><Icon className="size-4" />{l}</button>
          ))}
        </div>
        {c && (tab === "m" ? (
          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground">Período: Últimos 30 dias</p>
            {!m ? pulse("sm:grid-cols-2 lg:grid-cols-4") : !m.ok ? (
              <div role="alert" className={box}>
                <p>Não foi possível carregar as métricas</p>
                <Button variant="outline" className="mt-3 h-8 px-3 text-sm" onClick={() => setAttempt((n) => n + 1)}><IconRefresh className="mr-2 size-4" /> Tentar novamente</Button>
              </div>
            ) : empty ? (
              <div className={box}>Sem atividade no período</div>
            ) : (<>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {card(IconEye, "Impressões", compactNumber(m.m.impressions))}
                {card(IconTargetArrow, "Alcance", compactNumber(m.m.reach))}
                {card(IconClick, "Cliques", compactNumber(m.m.clicks))}
                {card(IconCurrencyDollar, "Investimento", currency(m.m.spend))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {card(IconChartBar, "CTR", `${m.m.ctr.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`)}
                {card(IconCurrencyDollar, "CPC Médio", currency(m.m.cpc))}
              </div>
            </>)}
            <Performance accountId={c.id} formatCurrency={currency} />
          </div>
        ) : !vol ? pulse("sm:grid-cols-2") : vol.ok ? <Volume v={vol.v} variant="aba" /> : <div role="alert" className={box}>Não foi possível carregar o histórico de volume desta conta.</div>)}
      </div>
    </Modal>
  );
}

type OperationalMode = "registro" | "verificar" | "campanha";

export function OperationalControlModal({ state, onClose, onDone }: {
  state: { kind: OperationalStatusKind; accounts: AdAccountRow[] } | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [mode, setMode] = useState<OperationalMode>("registro");
  const [active, setActive] = useState(true);
  const [note, setNote] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [objective, setObjective] = useState<ControlledTestObjective>("OUTCOME_TRAFFIC");
  const [error, setError] = useState<string | null>(null);

  const key = state ? `${state.kind}:${state.accounts.map((c) => c.id).join(",")}` : "";
  const [prevKey, setPrevKey] = useState("");
  if (key !== prevKey) {
    setPrevKey(key);
    if (state) {
      const single = state.accounts.length === 1 ? state.accounts[0] : null;
      const currentAt = single ? (state.kind === "testada" ? single.testedAt : single.warmedAt) : null;
      const currentNote = single ? (state.kind === "testada" ? single.testedNote : single.warmedNote) : null;
      setMode("registro");
      setActive(!currentAt || !!currentNote || state.accounts.length > 1);
      setNote(currentNote ?? "");
      setCampaignName("");
      setObjective("OUTCOME_TRAFFIC");
      setError(null);
    }
  }

  const close = () => {
    setError(null);
    onClose();
  };

  if (!state) return null;
  const { kind, accounts } = state;
  const ids = accounts.map((c) => c.id);
  const singleAccount = accounts.length === 1 ? accounts[0] : null;
  const kindTitle = kind === "testada" ? "Testada" : "Aquecida";
  const Icon = kind === "testada" ? IconTestPipe : IconFlame;
  const singleAt = singleAccount ? (kind === "testada" ? singleAccount.testedAt : singleAccount.warmedAt) : null;
  const singleNote = singleAccount ? (kind === "testada" ? singleAccount.testedNote : singleAccount.warmedNote) : null;

  const modes: { id: OperationalMode; label: string }[] = [
    { id: "registro", label: "Registrar status" },
    ...(kind === "testada" ? [{ id: "verificar" as const, label: "Verificar e testar" }] : []),
    { id: "campanha", label: "Campanha PAUSED" },
  ];

  const finishLabel = mode === "registro"
    ? (active ? `Marcar como ${kindTitle.toLowerCase()}` : `Desmarcar ${kindTitle.toLowerCase()}`)
    : mode === "verificar" ? "Verificar na Meta" : "Enfileirar em PAUSED";

  const run = () => start(async () => {
    setError(null);
    if (mode === "registro") {
      const r = await updateAccountsOperationalStatus({ ids, kind, active, note });
      if (!r.ok) return setError(r.error);
      onDone(r.msg);
      router.refresh();
      close();
      return;
    }
    if (mode === "verificar") {
      const r = await verifyAndRecordAccountTests({ ids, note });
      if (!r.ok) return setError(r.error);
      onDone(r.msg);
      router.refresh();
      close();
      return;
    }
    const r = await enqueueAccountTestCampaign({ ids, kind, campaignName, objective, activateOnPublish: false });
    if (!r.ok) return setError(r.error);
    toast.success(r.msg, { action: { label: "Abrir na Fila", onClick: () => router.push(`/fila?job=${r.jobId}`) } });
    onDone(r.msg);
    router.refresh();
    close();
  });

  return (
    <Modal
      open={!!state}
      onClose={close}
      bare
      className="max-w-lg"
      busy={busy}
      error={error}
      finishLabel={finishLabel}
      onFinish={run}
      title={<><Icon className={cn("size-5", kind === "testada" ? "text-blue-500" : "text-warning")} /> Controle: {kindTitle}</>}
    >
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          {singleAccount ? (singleAccount.nickname || singleAccount.name) : `${accounts.length} contas selecionadas`}
        </p>

        {singleAccount && singleAt && (
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
            <span className="font-medium">Registro atual:</span>{" "}
            {kindTitle} em {new Date(singleAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
            {singleNote && <p className="mt-1 text-muted-foreground">{singleNote}</p>}
          </div>
        )}

        <div role="tablist" className="grid h-9 w-full rounded-lg bg-muted p-[3px]" style={{ gridTemplateColumns: `repeat(${modes.length}, minmax(0, 1fr))` }}>
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => { setMode(m.id); setError(null); }}
              className={cn("inline-flex items-center justify-center rounded-md px-2 text-xs font-medium transition-colors sm:text-sm", mode === m.id ? "bg-background text-foreground shadow-sm dark:bg-input/30" : "text-muted-foreground hover:text-foreground")}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === "registro" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setActive(true)}
                className={cn("rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors", active ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:bg-muted/40")}
              >
                Marcar como {kindTitle.toLowerCase()}
              </button>
              <button
                type="button"
                aria-pressed={!active}
                onClick={() => setActive(false)}
                className={cn("rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors", !active ? "border-destructive/60 bg-destructive/10 text-foreground" : "border-border text-muted-foreground hover:bg-muted/40")}
              >
                Desmarcar registro
              </button>
            </div>
            {active && (
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">Nota operacional (opcional)</span>
                <textarea
                  data-autofocus
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={MAX_OPERATIONAL_NOTE}
                  rows={3}
                  placeholder={kind === "testada" ? "Ex.: Setup validado, cartão ativo e pixel conferido" : "Ex.: Campanha inicial em revisão/aquecimento legítimo"}
                  className="w-full resize-none rounded-lg border border-input bg-secondary px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                />
                <span className="block text-right text-[11px] tabular-nums text-muted-foreground">{note.length}/{MAX_OPERATIONAL_NOTE}</span>
              </label>
            )}
          </div>
        )}

        {mode === "verificar" && (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 rounded-lg border border-success/20 bg-success/5 p-3 text-xs text-muted-foreground">
              <IconShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
              <p>Consulta status da conta, forma de pagamento, pixels e páginas na Meta. Contas aprovadas recebem o registro de <strong>Testada</strong> automaticamente.</p>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Nota operacional (opcional)</span>
              <input
                data-autofocus
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={MAX_OPERATIONAL_NOTE}
                placeholder="Setup verificado e aprovado na Meta"
                className="h-9 w-full rounded-lg border border-input bg-secondary px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
            </label>
          </div>
        )}

        {mode === "campanha" && (
          <div className="space-y-3">
            <div className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs text-muted-foreground">
              Cria uma campanha técnica por conta <strong>sempre pausada (PAUSED)</strong> e marcada como <strong>Teste/Aquecimento</strong> na Fila de Processamento. Nunca publica ativa nem gera gasto automático.
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Nome da campanha (opcional)</span>
              <input
                data-autofocus
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                maxLength={120}
                placeholder={kind === "testada" ? "[TESTE] Validação técnica" : "[AQUECIMENTO] Validação técnica"}
                className="h-9 w-full rounded-lg border border-input bg-secondary px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Objetivo da campanha</span>
              <Select value={objective} onChange={(e) => setObjective(e.target.value as ControlledTestObjective)} className="h-9 w-full rounded-lg border border-input bg-secondary px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40">
                <option value="OUTCOME_TRAFFIC">Tráfego (OUTCOME_TRAFFIC)</option>
                <option value="OUTCOME_AWARENESS">Reconhecimento (OUTCOME_AWARENESS)</option>
                <option value="OUTCOME_ENGAGEMENT">Engajamento (OUTCOME_ENGAGEMENT)</option>
              </Select>
            </label>
          </div>
        )}
      </div>
    </Modal>
  );
}
