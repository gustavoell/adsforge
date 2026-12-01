"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { IconChartBar, IconClick, IconCurrencyDollar, IconExternalLink, IconEye, IconRefresh, IconTargetArrow } from "@/components/icons/tabler";
import { IconChartHistogram } from "@/components/icons/tabler-contas";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { editarConta } from "./actions";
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

type Lido<T> = { id: string; n: number; r: T } | null;

// lê ao abrir (e no "Tentar novamente"); trocar de conta descarta a leitura anterior
function useLeitura<T>(id: string | null, n: number, load: (id: string) => Promise<T>) {
  const [res, setRes] = useState<Lido<T>>(null);
  useEffect(() => {
    if (!id) return;
    let vivo = true;
    void load(id).then((r) => { if (vivo) setRes({ id, n, r }); });
    return () => { vivo = false; };
  }, [id, n, load]);
  return res && res.id === id && res.n === n ? res.r : null;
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
            <div className="flex flex-col gap-6 rounded-xl border border-border bg-card py-6 shadow-sm">
              <div className="grid gap-2 px-6">
                <h3 className="text-sm font-semibold">Performance ao Longo do Tempo</h3>
                <p className="text-xs text-muted-foreground">Visualize a evolução das suas métricas nos últimos 30 dias</p>
              </div>
              <div className="px-6">
                <div className="flex h-32 items-center justify-center rounded-md border-2 border-dashed border-muted-foreground/25 text-center">
                  <div>
                    <IconChartBar className="mx-auto mb-2 size-8 text-muted-foreground/50" />
                    <p className="text-sm text-muted-foreground">Em breve</p>
                    <p className="text-xs text-muted-foreground/70">Gráficos interativos em breve</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : !vol ? pulso("sm:grid-cols-2") : vol.ok ? <Volume v={vol.v} variante="aba" /> : <div role="alert" className={caixa}>Não foi possível carregar o histórico de volume desta conta.</div>)}
      </div>
    </Modal>
  );
}
