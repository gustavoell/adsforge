"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { IconChartBar, IconClick, IconCurrencyDollar, IconExternalLink, IconEye, IconRefresh, IconTargetArrow } from "@/components/icons/tabler";
import { IconShieldCheck } from "@/components/icons/tabler-conexoes";
import { IconChartHistogram, IconFlame, IconTestPipe } from "@/components/icons/tabler-contas";
import { Button } from "@/components/ui/button";
import { MAX_OPERATIONAL_NOTE, type ControlledTestObjective, type StatusOperacionalKind } from "@/lib/contas";
import type { PontoDia } from "@/lib/metricas";
import { cn } from "@/lib/utils";
import { atualizarStatusOperacionalContas, editarConta, enfileirarCampanhaTesteContas, verificarERegistrarTesteContas } from "./actions";
import { desempenhoConta } from "./desempenho-actions";
import { metricasConta, volumeConta } from "./ferramentas-actions";
import type { ContaRow } from "./contas-view";
import { compacto } from "./gasto";
import { Volume } from "./volume";

export function EditarApelido({ conta, onClose }: { conta: ContaRow | null; onClose: () => void }) {
  const [busy, start] = useTransition();
  const [val, setVal] = useState<{ id: string; v: string } | null>(null);
  const v = val && val.id === conta?.id ? val.v : conta?.nickname ?? "";
  return (
    <Modal
      open={!!conta} onClose={onClose} title="Editar apelido" className="max-w-md" finishLabel="Salvar" busy={busy}
      onFinish={() => start(async () => { const fd = new FormData(); fd.set("id", conta!.id); fd.set("nickname", v); await editarConta(fd); setVal(null); onClose(); })}
    >
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">{conta?.name}</span>
        <input data-autofocus value={v} maxLength={80} placeholder="Apelido" onChange={(e) => setVal({ id: conta!.id, v: e.target.value })} className="h-9 w-full rounded-lg border border-white/8 bg-secondary px-3" />
      </label>
    </Modal>
  );
}

type Lido<T> = { id: string; n: number | string; r: T } | null;

// lê ao abrir (e no "Tentar novamente"); trocar de conta descarta a leitura anterior
function useLeitura<T>(id: string | null, n: number | string, load: (id: string) => Promise<T>) {
  const [res, setRes] = useState<Lido<T>>(null);
  useEffect(() => {
    if (!id) return;
    let vivo = true;
    void load(id).then((r) => { if (vivo) setRes({ id, n, r }); });
    return () => { vivo = false; };
  }, [id, n, load]);
  return res && res.id === id && res.n === n ? res.r : null;
}

const DIAS_DESEMPENHO = [7, 14, 30] as const;
type DiasDesempenho = (typeof DIAS_DESEMPENHO)[number];
type MetricaDia = Exclude<keyof PontoDia, "dia">;
const diaCurto = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

function Desempenho({ contaId, moeda }: { contaId: string; moeda: (n: number) => string }) {
  const [dias, setDias] = useState<DiasDesempenho>(30);
  const [metrica, setMetrica] = useState<MetricaDia>("investimento");
  const [tentativa, setTentativa] = useState(0);
  // falha de rede/deploy rejeita a promessa; sem o catch o esqueleto ficaria preso, sem "Tentar novamente"
  const load = useCallback((id: string) => desempenhoConta(id, dias).catch(() => ({ ok: false as const, error: "Falha ao carregar." })), [dias]);
  const d = useLeitura(contaId, `${dias}:${tentativa}`, load);
  const metricas: [MetricaDia, string][] = [
    ["investimento", "Investimento"], ["impressoes", "Impressões"], ["cliques", "Cliques"],
    ...(d?.ok && d.resultado ? [["resultados", d.resultado] as [MetricaDia, string]] : []),
  ];
  const atual = metricas.find(([k]) => k === metrica) ?? metricas[0];
  const valor = (n: number) => (atual[0] === "investimento" ? moeda(n) : n.toLocaleString("pt-BR"));
  const vazio = d?.ok && d.pontos.every((p) => !p.investimento && !p.impressoes && !p.cliques && !p.resultados);
  const caixa = "flex h-56 flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border text-center text-sm text-muted-foreground";
  return (
    <div className="flex flex-col gap-6 rounded-xl border border-border bg-card py-6 shadow-sm">
      <div className="grid grid-cols-[1fr_auto] items-start gap-2 px-6">
        <h3 className="text-sm font-semibold">Performance ao Longo do Tempo</h3>
        <Select aria-label="Período do gráfico" value={dias} onChange={(e) => setDias(Number(e.target.value) as DiasDesempenho)} className="row-span-2 h-8 w-36 rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30">
          {DIAS_DESEMPENHO.map((n) => <option key={n} value={n}>Últimos {n} dias</option>)}
        </Select>
        <p className="text-xs text-muted-foreground">Visualize a evolução das suas métricas nos últimos {dias} dias</p>
      </div>
      <div className="space-y-3 px-6">
        {!d ? <div className="h-56 animate-pulse rounded bg-muted/40" /> : !d.ok ? (
          <div role="alert" className={caixa}>
            <p>Não foi possível carregar o gráfico: {d.error}</p>
            <Button variant="outline" className="h-8 px-3 text-sm" onClick={() => setTentativa((n) => n + 1)}><IconRefresh className="mr-2 size-4" /> Tentar novamente</Button>
          </div>
        ) : vazio ? (
          <div className={caixa}>Sem atividade no período</div>
        ) : (<>
          <div role="tablist" className="flex flex-wrap gap-1">
            {metricas.map(([k, l]) => (
              <button
                key={k} role="tab" type="button" aria-selected={atual[0] === k} onClick={() => setMetrica(k)}
                className={cn("h-7 rounded-md px-2.5 text-xs font-medium transition-colors", atual[0] === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
              >{l}</button>
            ))}
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.pontos} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="grad-desempenho" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-chart-1)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--color-chart-1)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.5} />
                <XAxis dataKey="dia" tickFormatter={diaCurto} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
                <YAxis width={48} tickFormatter={(v: number) => compacto(v)} allowDecimals={atual[0] === "investimento"} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                <Tooltip labelFormatter={(l) => diaCurto(String(l))} formatter={(v) => [valor(Number(v)), atual[1]]} />
                <Area type="monotone" dataKey={atual[0]} name={atual[1]} stroke="var(--color-chart-1)" strokeWidth={2} fill="url(#grad-desempenho)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>)}
      </div>
    </div>
  );
}

export function DetalhesConta({ conta, onClose }: { conta: ContaRow | null; onClose: () => void }) {
  const [tab, setTab] = useState<"m" | "v">("m");
  const [tentativa, setTentativa] = useState(0);
  const c = conta;
  const m = useLeitura(c?.id ?? null, tentativa, metricasConta);
  const vol = useLeitura(c?.id ?? null, 0, volumeConta);
  const fechar = () => { setTab("m"); onClose(); };
  const moeda = (n: number) => {
    try { return n.toLocaleString("pt-BR", { style: "currency", currency: c?.currency ?? "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }); } catch { return n.toFixed(2); }
  };
  // cartão da referência (card py-6 > p-3): ícone em cima, rótulo e valor embaixo
  const cartao = (Icone: typeof IconEye, label: string, value: string) => (
    <div className="flex flex-col gap-6 rounded-xl border border-border bg-card py-6 shadow-sm">
      <div className="p-3">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10"><Icone className="size-4 text-primary" /></div>
        <div className="mt-2"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-0.5 text-xl font-bold tracking-tight">{value}</p></div>
      </div>
    </div>
  );
  const caixa = "rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground shadow-sm";
  const vazio = m?.ok && !m.m.impressoes && !m.m.cliques && !m.m.alcance && !m.m.investimento;
  const pulso = (cols: string) => <div className={cn("grid gap-3", cols)}>{[0, 1, 2, 3].map((i) => <div key={i} className="h-40 animate-pulse rounded bg-muted/40" />)}</div>;
  return (
    <Modal open={!!c} onClose={fechar} title="Detalhes da conta" className="sm:max-w-3xl" bare finishLabel="Fechar" onFinish={fechar}
      // rodapé da referência: o link fica à esquerda do Fechar, na mesma linha
      rodape={c && (
        <Link href={`/contas/${c.id}/historico-volume`} onClick={fechar} className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-sm font-medium whitespace-nowrap shadow-xs hover:bg-muted sm:w-auto dark:border-input dark:bg-input/30 dark:hover:bg-input/50">
          <IconExternalLink className="size-3.5" /> Abrir página de volume
        </Link>
      )}>
      <div className="space-y-4">
        <p className="-mt-2 text-sm text-muted-foreground">{c?.nickname || c?.name}: Métricas de performance e histórico de volume em um só lugar.</p>
        <div role="tablist" className="grid h-9 w-full grid-cols-2 rounded-lg bg-muted p-[3px]">
          {([["m", "Métricas", IconChartBar], ["v", "Histórico de volume", IconChartHistogram]] as const).map(([id, l, Icone]) => (
            <button
              key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn("inline-flex items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors", tab === id ? "bg-background text-foreground shadow-sm dark:bg-input/30" : "text-muted-foreground hover:text-foreground")}
            ><Icone className="size-4" />{l}</button>
          ))}
        </div>
        {c && (tab === "m" ? (
          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground">Período: Últimos 30 dias</p>
            {!m ? pulso("sm:grid-cols-2 lg:grid-cols-4") : !m.ok ? (
              <div role="alert" className={caixa}>
                <p>Não foi possível carregar as métricas</p>
                <Button variant="outline" className="mt-3 h-8 px-3 text-sm" onClick={() => setTentativa((n) => n + 1)}><IconRefresh className="mr-2 size-4" /> Tentar novamente</Button>
              </div>
            ) : vazio ? (
              <div className={caixa}>Sem atividade no período</div>
            ) : (<>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {cartao(IconEye, "Impressões", compacto(m.m.impressoes))}
                {cartao(IconTargetArrow, "Alcance", compacto(m.m.alcance))}
                {cartao(IconClick, "Cliques", compacto(m.m.cliques))}
                {cartao(IconCurrencyDollar, "Investimento", moeda(m.m.investimento))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {cartao(IconChartBar, "CTR", `${m.m.ctr.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`)}
                {cartao(IconCurrencyDollar, "CPC Médio", moeda(m.m.cpc))}
              </div>
            </>)}
            <Desempenho contaId={c.id} moeda={moeda} />
          </div>
        ) : !vol ? pulso("sm:grid-cols-2") : vol.ok ? <Volume v={vol.v} variante="aba" /> : <div role="alert" className={caixa}>Não foi possível carregar o histórico de volume desta conta.</div>)}
      </div>
    </Modal>
  );
}

type ModoOperacional = "registro" | "verificar" | "campanha";

export function ControleOperacionalModal({ state, onClose, onDone }: {
  state: { kind: StatusOperacionalKind; contas: ContaRow[] } | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [modo, setModo] = useState<ModoOperacional>("registro");
  const [active, setActive] = useState(true);
  const [note, setNote] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [objective, setObjective] = useState<ControlledTestObjective>("OUTCOME_TRAFFIC");
  const [error, setError] = useState<string | null>(null);

  const key = state ? `${state.kind}:${state.contas.map((c) => c.id).join(",")}` : "";
  const [prevKey, setPrevKey] = useState("");
  if (key !== prevKey) {
    setPrevKey(key);
    if (state) {
      const unica = state.contas.length === 1 ? state.contas[0] : null;
      const atualAt = unica ? (state.kind === "testada" ? unica.testedAt : unica.warmedAt) : null;
      const atualNote = unica ? (state.kind === "testada" ? unica.testedNote : unica.warmedNote) : null;
      setModo("registro");
      setActive(!atualAt || !!atualNote || state.contas.length > 1);
      setNote(atualNote ?? "");
      setCampaignName("");
      setObjective("OUTCOME_TRAFFIC");
      setError(null);
    }
  }

  const fechar = () => {
    setError(null);
    onClose();
  };

  if (!state) return null;
  const { kind, contas } = state;
  const ids = contas.map((c) => c.id);
  const unica = contas.length === 1 ? contas[0] : null;
  const tituloKind = kind === "testada" ? "Testada" : "Aquecida";
  const Icone = kind === "testada" ? IconTestPipe : IconFlame;
  const atualAt = unica ? (kind === "testada" ? unica.testedAt : unica.warmedAt) : null;
  const atualNote = unica ? (kind === "testada" ? unica.testedNote : unica.warmedNote) : null;

  const modos: { id: ModoOperacional; label: string }[] = [
    { id: "registro", label: "Registrar status" },
    ...(kind === "testada" ? [{ id: "verificar" as const, label: "Verificar e testar" }] : []),
    { id: "campanha", label: "Campanha PAUSED" },
  ];

  const finishLabel = modo === "registro"
    ? (active ? `Marcar como ${tituloKind.toLowerCase()}` : `Desmarcar ${tituloKind.toLowerCase()}`)
    : modo === "verificar" ? "Verificar na Meta" : "Enfileirar em PAUSED";

  const executar = () => start(async () => {
    setError(null);
    if (modo === "registro") {
      const r = await atualizarStatusOperacionalContas({ ids, kind, active, note });
      if (!r.ok) return setError(r.error);
      onDone(r.msg);
      router.refresh();
      fechar();
      return;
    }
    if (modo === "verificar") {
      const r = await verificarERegistrarTesteContas({ ids, note });
      if (!r.ok) return setError(r.error);
      onDone(r.msg);
      router.refresh();
      fechar();
      return;
    }
    const r = await enfileirarCampanhaTesteContas({ ids, kind, campaignName, objective, activateOnPublish: false });
    if (!r.ok) return setError(r.error);
    toast.success(r.msg, { action: { label: "Abrir na Fila", onClick: () => router.push(`/fila?job=${r.jobId}`) } });
    onDone(r.msg);
    router.refresh();
    fechar();
  });

  return (
    <Modal
      open={!!state}
      onClose={fechar}
      bare
      className="max-w-lg"
      busy={busy}
      error={error}
      finishLabel={finishLabel}
      onFinish={executar}
      title={<><Icone className={cn("size-5", kind === "testada" ? "text-blue-500" : "text-amber-500")} /> Controle: {tituloKind}</>}
    >
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          {unica ? (unica.nickname || unica.name) : `${contas.length} contas selecionadas`}
        </p>

        {unica && atualAt && (
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
            <span className="font-medium">Registro atual:</span>{" "}
            {tituloKind} em {new Date(atualAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
            {atualNote && <p className="mt-1 text-muted-foreground">{atualNote}</p>}
          </div>
        )}

        <div role="tablist" className="grid h-9 w-full rounded-lg bg-muted p-[3px]" style={{ gridTemplateColumns: `repeat(${modos.length}, minmax(0, 1fr))` }}>
          {modos.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={modo === m.id}
              onClick={() => { setModo(m.id); setError(null); }}
              className={cn("inline-flex items-center justify-center rounded-md px-2 text-xs font-medium transition-colors sm:text-sm", modo === m.id ? "bg-background text-foreground shadow-sm dark:bg-input/30" : "text-muted-foreground hover:text-foreground")}
            >
              {m.label}
            </button>
          ))}
        </div>

        {modo === "registro" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setActive(true)}
                className={cn("rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors", active ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:bg-muted/40")}
              >
                Marcar como {tituloKind.toLowerCase()}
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

        {modo === "verificar" && (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-muted-foreground">
              <IconShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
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

        {modo === "campanha" && (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-muted-foreground">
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
