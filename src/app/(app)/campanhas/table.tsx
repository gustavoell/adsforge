"use client";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/app/data-table";
import { Facebook } from "@/components/app/facebook-icon";
import { Dica } from "@/components/dica";
import { IconAlertCircle, IconBookmark, IconBrowserCheck, IconCopy, IconExternalLink, IconFolder, IconLayoutGrid, IconLoader2, IconPlayerPause, IconPlayerPlay, IconPlus, IconRefresh, IconSearch, IconTrash, IconX } from "@/components/icons/tabler";
import { IconClipboardCopy, IconDotsVertical, IconEdit, IconPencil } from "@/components/icons/tabler-campanhas";
import { Button, buttonVariants } from "@/components/ui/button";
import { balde, contagens, FILTROS_PADRAO, filtrar, lerMemoria, loadVisoes, PERIODO_PADRAO, salvarMemoria, saveVisao, VISOES, type Filtros, type Periodo, type VisaoSalva } from "@/lib/campanhas";
import type { BudgetKind } from "@/lib/meta/manage";
import { cn } from "@/lib/utils";
import { AccountPicker, caixa } from "../criar-campanha/steps/account-picker";
import { Switch } from "../criar-campanha/steps/ui";
import type { AccountOpt } from "../criar-campanha/types";
import { AtualizarButton, DuplicacoesButton, PeriodPicker, StatusFilter, useAtualizar, Veiculacao, type Duplicacao } from "./filtros-ui";
import { acaoEmMassa, deleteObject, duplicateCampaign, setBudget, setStatus } from "./actions";
import { resumoMassa, type AcaoMassa, type AjusteOrcamento, type ResultadoItem } from "./massa";

export type Metricas = Record<
  "reach" | "ctr" | "clicks" | "linkClicks" | "cpcLink" | "frequency" | "uniqueClicks" | "outbound" | "cpOutbound" | "pageView" | "cpPageView" | "viewContent" | "cpViewContent"
  | "addToCart" | "cpAddToCart" | "checkout" | "cpCheckout" | "paymentInfo" | "cpPaymentInfo" | "purchase" | "cpPurchase" | "purchaseValue" | "roas" | "lead" | "cpLead", number>;
export type Row = {
  id: string; accountId: string; fbAccount: string; accountName: string; currency: string; name: string; status: string; effective: string; canAct: boolean;
  objective: string | null; thumb: string | null;
  budgetKind: BudgetKind | null; budgetAmount: number; budgetInherited: string; bidMain: string; bidSub: string;
  spend: number; impressions: number; m: Metricas; reasons: string[];
};
type Level = "campaign" | "adset" | "ad";
type R = { ok: true } | { ok: false; error: string };

const int = (v: number) => new Intl.NumberFormat("pt-BR").format(v);
const money = (v: number, cur: string) => { try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v); } catch { return `${v.toFixed(2)} ${cur}`; } };
const num = "tabular-nums text-muted-foreground"; // células de métrica da referência
// largura da referência: lá o minWidth vai na célula com o padding dentro; aqui desconta o px-3 (24px) da DataTable
const W = (w: number, c: ReactNode) => <div style={{ minWidth: Math.max(0, w - 24) }}>{c}</div>;

// dica da chave Ativar/Pausar por status (textos da referência)
const DICA_STATUS: Record<string, string> = {
  ACTIVE: "Campanha em veiculação e recebendo impressões normalmente",
  PAUSED: "Campanha pausada manualmente. Clique em \"Ativar\" para retomar a veiculação",
  DELETED: "Campanha foi excluída e não pode mais ser reativada",
  ARCHIVED: "Campanha arquivada. Pode ser desarquivada para voltar a veicular",
  IN_PROCESS: "Campanha está sendo processada pelo Facebook. Aguarde alguns minutos",
  WITH_ISSUES: "Existem problemas impedindo a veiculação. Verifique o Gerenciador de Anúncios do Facebook",
  PENDING_REVIEW: "Anúncio aguardando revisão do Facebook. Pode levar até 24 horas",
  DISAPPROVED: "Anúncio reprovado por violar políticas do Facebook. Edite o criativo ou texto",
  PREAPPROVED: "Anúncio pré-aprovado, aguardando ativação",
  PENDING_BILLING_INFO: "Aguardando informações de pagamento. Configure o método de cobrança na conta",
  CAMPAIGN_PAUSED: "Pausado porque a campanha pai está pausada",
  ADSET_PAUSED: "Pausado porque o conjunto de anúncios está pausado",
};
const PATH: Record<Level, [string, string]> = { campaign: ["campaigns", "campaign"], adset: ["adsets", "adset"], ad: ["ads", "ad"] };
// link do Gerenciador como a referência (editar = /edit)
const gerenciador = (level: Level, fbAccount: string, ids: string[], editar = false) =>
  `https://business.facebook.com/adsmanager/manage/${PATH[level][0]}${editar ? "/edit" : ""}?act=${fbAccount}&selected_${PATH[level][1]}_ids=${ids.join(",")}`;
const copiar = (t: string, ok: string) => navigator.clipboard.writeText(t).then(() => toast.success(ok), () => toast.error("Não foi possível copiar"));
const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

// roda as server actions em sequência e avisa a primeira falha
function useRodar() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const rodar = (fns: (() => Promise<R>)[], confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => {
      for (const f of fns) { const r = await f(); if (!r.ok) { toast.error(r.error); break; } }
      router.refresh();
    });
  };
  return { pending, rodar };
}

// lotes pequenos: cada chamada termina longe do timeout da plataforma e o resumo junta o que já voltou
const LOTE = 20;
function useMassa(level: Level) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const executar = (acao: AcaoMassa, alvo: Row[], o: { confirmText?: string; orcamento?: AjusteOrcamento; ignorados?: number } = {}) => {
    if (!alvo.length || (o.confirmText && !window.confirm(o.confirmText))) return;
    start(async () => {
      const resultados: ResultadoItem[] = [];
      for (let i = 0; i < alvo.length; i += LOTE) {
        const itens = alvo.slice(i, i + LOTE).map((r) => ({ accountId: r.accountId, id: r.id, nivel: level }));
        const r = await acaoEmMassa({ acao, itens, confirmar: !!o.confirmText, orcamento: o.orcamento })
          .catch(() => ({ ok: false as const, error: `A conexão caiu no lote; ${alvo.length - i} item(ns) podem não ter sido processados. Atualize e confira.` }));
        if (!r.ok) { toast.error(r.error); break; }
        resultados.push(...r.resultados);
      }
      if (resultados.length) {
        const { ok, falhas } = resumoMassa(resultados);
        const nome = new Map(alvo.map((r) => [r.id, r.name]));
        const extra = o.ignorados ? ` · ${plural(o.ignorados, "ignorado sem orçamento próprio", "ignorados sem orçamento próprio")}` : "";
        if (!falhas) toast.success(`${plural(ok, "item concluído", "itens concluídos")}${extra}`);
        else toast.error(`${ok} ok, ${plural(falhas, "falha", "falhas")}${extra}`, { description: resultados.filter((r) => !r.ok).slice(0, 3).map((r) => `${nome.get(r.id) ?? r.id}: ${r.erro}`).join(" · ") });
      }
      router.refresh();
    });
  };
  return { pending, executar };
}

function OrcamentoMassa({ alvo, disabled, className, onAplicar }: { alvo: Row[]; disabled: boolean; className: string; onAplicar: (a: AjusteOrcamento, aplicaveis: Row[]) => void }) {
  const [open, setOpen] = useState(false);
  const [modo, setModo] = useState<AjusteOrcamento["modo"]>("percentual");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const aplicaveis = alvo.filter((r) => r.budgetKind);
  const moedas = new Set(aplicaveis.map((r) => r.currency));
  const aplicar = () => {
    const v = Number(value.replace(",", "."));
    if (modo === "valor" && (!Number.isFinite(v) || v < 1)) return setError("Orçamento mínimo: 1");
    if (modo === "percentual" && (!Number.isFinite(v) || v === 0 || v < -90 || v > 1000)) return setError("Use de -90% a +1000%, diferente de zero");
    setOpen(false);
    onAplicar(modo === "valor" ? { modo, valor: v } : { modo, percentual: v }, aplicaveis);
  };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); if (o) { setValue(""); setError(null); } }}>
      <Popover.Trigger disabled={disabled || !aplicaveis.length} title={aplicaveis.length ? undefined : "Nenhum item selecionado tem orçamento próprio"}
        render={<Button type="button" variant="outline" size="sm" className={className} />}><IconPencil />Orçamento</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6} className="z-50">
          <Popover.Popup initialFocus={input} className={cn(caixa, "w-80")} onKeyDown={(e) => { if (e.key === "Enter" && e.target === input.current) { e.preventDefault(); aplicar(); } }}>
            <div className="border-b border-border px-4 py-3">
              <p className="text-sm font-medium">Alterar orçamento</p>
              <p className="text-xs text-muted-foreground">
                {plural(aplicaveis.length, "item com orçamento próprio", "itens com orçamento próprio")}
                {alvo.length > aplicaveis.length && ` · ${alvo.length - aplicaveis.length} sem (ficam de fora)`}
              </p>
            </div>
            <div className="space-y-2 px-4 py-3">
              <div className="flex gap-1 rounded-md bg-muted p-0.5">
                {(["percentual", "valor"] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={modo === m} onClick={() => { setModo(m); setError(null); }}
                    className={cn("flex-1 cursor-pointer rounded px-2 py-1 text-xs", modo === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    {m === "percentual" ? "Ajustar em %" : "Valor fixo"}
                  </button>
                ))}
              </div>
              <input ref={input} type="number" step={modo === "valor" ? "0.01" : "1"} value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error}
                aria-label={modo === "valor" ? "Novo orçamento" : "Percentual"} placeholder={modo === "valor" ? "Ex.: 50" : "Ex.: 20 ou -15"}
                className="h-9 w-full rounded-md border border-input bg-input/30 px-3 py-1 text-left text-base tabular-nums shadow-xs outline-none [appearance:textfield] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
              <p className="text-[11px] text-muted-foreground">
                {modo === "valor"
                  ? `Mantém o tipo (diário ou vitalício) de cada item${moedas.size > 1 ? "; o valor vale na moeda de cada conta" : ""}.`
                  : "Parte do orçamento atual na Meta; nunca fica abaixo de 1 na moeda da conta."}
              </p>
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="button" size="sm" onClick={aplicar}>Aplicar</Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function BudgetEdit({ row, level }: { row: Row; level: "campaign" | "adset" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const kind = row.budgetKind;
  const valor = kind ? money(row.budgetAmount, row.currency) : row.budgetInherited || "—";
  const sub = kind && <p className="text-[11px] text-muted-foreground">{kind === "daily" ? "por dia" : "Total"}</p>;
  if (!kind || !row.canAct) return <div className="text-right"><p className="font-medium tabular-nums">{valor}</p>{sub}</div>;
  const fechar = () => { setOpen(false); setError(null); };
  const salvar = () => {
    const v = Number(value.replace(",", "."));
    if (!Number.isFinite(v) || v < 1) return setError("Orçamento mínimo: 1");
    if (v === row.budgetAmount) return fechar();
    fechar();
    start(async () => {
      const r = await setBudget(row.accountId, level, row.id, kind, v);
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });
  };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { if (o) { setValue(String(row.budgetAmount)); setError(null); setOpen(true); } else fechar(); }}>
      <Popover.Trigger disabled={pending} title="Clique para editar o orçamento" className={cn("group/budget -mx-1 w-full cursor-pointer rounded px-1 text-right hover:bg-accent/50 focus:outline-none focus:ring-1 focus:ring-ring", pending && "cursor-wait opacity-60")}>
        <div className="flex items-center justify-end gap-1">
          <span className="font-medium tabular-nums">{valor}</span>
          {pending ? <IconLoader2 className="size-3 animate-spin text-muted-foreground" /> : <IconPencil className="size-3 text-muted-foreground opacity-0 transition-opacity group-hover/budget:opacity-100" />}
        </div>
        {sub}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Popover.Popup initialFocus={input} className={cn(caixa, "w-80")} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvar(); } }}>
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="text-sm font-medium">{kind === "daily" ? "Diário" : "Vitalício"}</p>
              <span className="text-xs text-muted-foreground">{row.currency}</span>
            </div>
            <div className="space-y-2 px-4 py-3">
              <input ref={input} type="number" step="0.01" min={1} value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} aria-invalid={!!error} aria-label="Orçamento"
                className="h-9 w-full rounded-md border border-input bg-input/30 px-3 py-1 text-left text-base tabular-nums shadow-xs outline-none [appearance:textfield] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
              <Button type="button" variant="ghost" size="sm" onClick={fechar}>Cancelar</Button>
              <Button type="button" size="sm" onClick={salvar}>Salvar</Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function RowMenu({ r, level, onVer }: { r: Row; level: Level; onVer?: () => void }) {
  const { pending, rodar } = useRodar();
  const on = r.effective === "ACTIVE";
  // gap-2 + mr-2 e ícone cinza como o DropdownMenuItem da referência (até a lixeira do Excluir)
  const item = "flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:opacity-50 [&_svg]:mr-2 [&_svg]:size-4 [&_svg]:text-muted-foreground";
  const abrir = (editar?: boolean) => window.open(gerenciador(level, r.fbAccount, [r.id], editar), "_blank", "noopener");
  return (
    <Menu.Root>
      <Menu.Trigger render={<Button variant="ghost" size="icon" className="size-8 opacity-0 transition-opacity group-hover/linha:opacity-100 data-[popup-open]:opacity-100 focus-visible:opacity-100" aria-label="Ações" />}>
        {pending ? <IconLoader2 className="size-4 animate-spin" /> : <IconDotsVertical className="size-4" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className={cn(caixa, "w-48 p-1")}>
            {onVer && <Menu.Item className={item} onClick={onVer}><IconLayoutGrid />{level === "campaign" ? "Ver Conjuntos" : "Ver Anúncios"}</Menu.Item>}
            <Menu.Item className={item} onClick={() => abrir()}><IconExternalLink />Abrir no gerenciador</Menu.Item>
            <Menu.Item className={item} onClick={() => copiar(r.name, "Copiado")}><IconClipboardCopy />Copiar nome</Menu.Item>
            {r.canAct && <>
              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
              {/* ativar pede confirmação: volta a gastar (segurança do AdsForge) */}
              <Menu.Item className={item} disabled={pending} onClick={() => rodar([() => setStatus(r.accountId, level, r.id, on ? "PAUSED" : "ACTIVE")], on ? undefined : `Ativar “${r.name}”? Ele volta a gastar orçamento.`)}>
                {on ? <><IconPlayerPause />Pausar</> : <><IconPlayerPlay />Ativar</>}
              </Menu.Item>
              <Menu.Item className={item} onClick={() => abrir(true)}><IconEdit />Editar</Menu.Item>
              {level === "campaign" && <Menu.Item className={item} disabled={pending} onClick={() => rodar([() => duplicateCampaign(r.accountId, r.id)], `Duplicar “${r.name}” com tudo dentro? A cópia nasce pausada.`)}><IconCopy />Duplicar</Menu.Item>}
              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
              <Menu.Item className={cn(item, "text-destructive")} disabled={pending} onClick={() => rodar([() => deleteObject(r.accountId, level, r.id)], `Excluir “${r.name}” na Meta? Isso não pode ser desfeito.`)}><IconTrash />Excluir</Menu.Item>
            </>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Chave({ r, level }: { r: Row; level: Level }) {
  const { pending, rodar } = useRodar();
  const on = r.effective === "ACTIVE";
  const pode = r.canAct && (on || r.effective === "PAUSED");
  return (
    <Dica delay={300} text={DICA_STATUS[r.effective] ?? DICA_STATUS.ACTIVE} className="max-w-[260px] text-center">
      <span className="inline-flex items-center">
        <Switch on={on} label={on ? "Pausar" : "Ativar"} disabled={!pode || pending}
          onChange={(v) => rodar([() => setStatus(r.accountId, level, r.id, v ? "ACTIVE" : "PAUSED")], v ? `Ativar “${r.name}”? Ele volta a gastar orçamento.` : undefined)} />
      </span>
    </Dica>
  );
}

const nomeBotao = "block max-w-full cursor-pointer truncate text-left font-medium text-foreground transition-colors hover:text-primary hover:underline";

// as 22 métricas extras da referência, na mesma ordem (todas visíveis)
const EXTRAS: [keyof Metricas, string, "int" | "money" | "freq" | "roas", number][] = [
  ["linkClicks", "Cliques no Link", "int", 110], ["cpcLink", "CPC do Link", "money", 110], ["frequency", "Frequência", "freq", 90], ["uniqueClicks", "Cliques únicos", "int", 110],
  ["outbound", "Cliques de saída", "int", 120], ["cpOutbound", "Custo por clique de saída", "money", 130], ["pageView", "Page Views", "int", 110], ["cpPageView", "Custo por Page View", "money", 130],
  ["viewContent", "Visualização de conteúdo", "int", 130], ["cpViewContent", "Custo por View Content", "money", 140], ["addToCart", "Add to Cart", "int", 110], ["cpAddToCart", "Custo por Add to Cart", "money", 130],
  ["checkout", "Checkout iniciado", "int", 140], ["cpCheckout", "Custo por Checkout", "money", 130], ["paymentInfo", "Add Payment Info", "int", 130], ["cpPaymentInfo", "Custo por Add Payment Info", "money", 150],
  ["purchase", "Vendas", "int", 100], ["cpPurchase", "Custo por Venda", "money", 130], ["purchaseValue", "Valor de Vendas", "money", 130], ["roas", "ROAS", "roas", 90],
  ["lead", "Cadastros", "int", 100], ["cpLead", "Custo por Cadastro", "money", 130],
];

function columnsFor(level: Level, ver: (r: Row) => void): Column<Row>[] {
  const metric = (id: string, header: string, get: (r: Row) => number, fmt: (v: number, r: Row) => string, w: number): Column<Row> => ({
    id, header, sortable: true, sortValue: get, cell: (r) => W(w, <span className={num}>{fmt(get(r), r)}</span>),
  });
  const fmts = { int: (v: number) => int(v), money: (v: number, r: Row) => money(v, r.currency), freq: (v: number) => (v > 0 ? v.toFixed(2) : "—"), roas: (v: number) => (v > 0 ? `${v.toFixed(2)}x` : "—") };
  const extras = EXTRAS.map(([k, h, f, w]) => metric(k, h, (r) => r.m[k], fmts[f], w));
  // conjuntos e anúncios da referência não dão size a essas colunas: valem os 150 padrão do TanStack
  const wb = level === "campaign" ? 100 : 150;
  const spend = metric("gasto", "Gasto", (r) => r.spend, (v, r) => money(v, r.currency), wb);
  const impressoes = metric("impressoes", "Impressões", (r) => r.impressions, int, wb);
  const ctr = metric("ctr", "CTR", (r) => r.m.ctr, (v) => `${v.toFixed(2)}%`, level === "campaign" ? 70 : 150);
  const alcance = metric("alcance", "Alcance", (r) => r.m.reach, int, wb);
  const head = level === "campaign" ? "Campanha" : level === "adset" ? "Conjunto" : "Anúncio";
  return [
    { id: "chave", header: "", cell: (r) => W(56, <Chave r={r} level={level} />) },
    ...(level === "ad" ? [{ id: "previa", header: "", cell: (r: Row) => (
      <div className="size-10 overflow-hidden rounded-lg bg-muted ring-1 ring-border">{r.thumb && /* eslint-disable-line @next/next/no-img-element */ <img src={r.thumb} alt="" loading="lazy" className="size-full object-cover" />}</div>
    ) } satisfies Column<Row>] : []),
    {
      id: "nome", header: head, sortable: true, sortValue: (r) => r.name,
      cell: (r) => (
        <div className="w-[256px] min-w-0">
          {level === "ad" ? <p className="truncate font-medium">{r.name}</p> : <button type="button" onClick={() => ver(r)} className={nomeBotao}>{r.name}</button>}
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{r.accountName}</p>
          {r.reasons.length > 0 && <ul className="mt-1 list-disc whitespace-normal pl-4 text-xs text-destructive">{r.reasons.map((m) => <li key={m}>{m}</li>)}</ul>}
        </div>
      ),
    },
    { id: "id", header: "ID", defaultVisible: false, cell: (r) => W(180, <span className="font-mono text-xs text-muted-foreground">{r.id}</span>) },
    { id: "veiculacao", header: "Veiculação", sortable: true, sortValue: (r) => balde(r.effective), cell: (r) => W(160, <Veiculacao b={balde(r.effective)} />) },
    ...(level === "campaign" ? [{ id: "objetivo", header: "Objetivo", sortable: true, sortValue: (r: Row) => r.objective ?? "", cell: (r: Row) => W(120, <span className="text-sm text-muted-foreground">{r.objective?.replace("OUTCOME_", "").replace(/_/g, " ").toLowerCase() || "—"}</span>) } satisfies Column<Row>] : []),
    ...(level !== "ad" ? [
      { id: "orcamento", header: "Orçamento", sortable: true, sortValue: (r: Row) => r.budgetAmount, cell: (r: Row) => W(110, <BudgetEdit row={r} level={level} />) } satisfies Column<Row>,
      // shortcut: lance só leitura (texto da referência); editar estratégia/valor pede uma action setBid nova
      { id: "lance", header: "Lance", sortable: true, sortValue: (r: Row) => r.bidSub, cell: (r: Row) => W(150, <div className="text-right"><p className="font-medium tabular-nums">{r.bidMain || r.bidSub || "—"}</p>{r.bidMain && r.bidSub && <p className="text-[11px] text-muted-foreground">{r.bidSub}</p>}</div>) } satisfies Column<Row>,
    ] : []),
    ...(level === "ad"
      ? [spend, impressoes, metric("cliques", "Cliques", (r) => r.m.clicks, int, 150), ctr]
      : level === "adset" ? [spend, alcance, impressoes] : [spend, alcance, impressoes, ctr]),
    ...extras,
    { id: "acoes", header: "", cell: (r) => <RowMenu r={r} level={level} onVer={level === "ad" ? undefined : () => ver(r)} /> },
  ];
}

// estado local que volta a seguir a prop quando a URL muda (voltar/avançar, memória restaurada)
function useEspelho(v: string[]): [string[], (x: string[]) => void] {
  const [x, setX] = useState(v);
  const [base, setBase] = useState(v.join());
  if (base !== v.join()) { setBase(v.join()); setX(v); }
  return [x, setX];
}

export function CampanhasView({ rows, level, periodo, contas, selecionadas, totals, errors, range, duplicacoes, campanhas, conjuntos, semParams }: {
  rows: Row[]; level: Level; periodo: Periodo; range: { since: string; until: string } | null; duplicacoes: Duplicacao[]; contas: AccountOpt[]; selecionadas: string[];
  totals: Record<Level, number>; errors: string[]; campanhas: string[]; conjuntos: string[]; semParams?: boolean;
}) {
  const router = useRouter();
  const at = useAtualizar();
  const { pending: emMassa, executar } = useMassa(level);
  const [f, setF] = useState<Filtros>({ ...FILTROS_PADRAO, periodo, contas: selecionadas });
  const [salvas, setSalvas] = useState<VisaoSalva[]>([]);
  // seleção de cada aba; a de campanhas/conjuntos filtra as abas seguintes (vai na URL só ao trocar de aba)
  const [selCamp, setSelCamp] = useEspelho(campanhas);
  const [selConj, setSelConj] = useEspelho(conjuntos);
  const [contasSel, setContasSel] = useEspelho(selecionadas); // marca na hora; a URL confirma quando o servidor responde
  const [selAd, setSelAd] = useState<string[]>([]);
  const sel = level === "campaign" ? selCamp : level === "adset" ? selConj : selAd;
  const setSel = level === "campaign" ? setSelCamp : level === "adset" ? setSelConj : setSelAd;

  type Go = { aba?: Level; contas?: string[]; periodo?: string; de?: string; ate?: string; campanhas?: string[]; conjuntos?: string[] };
  const url = (o: Go) => {
    const p = new URLSearchParams({ aba: o.aba ?? level, periodo: o.periodo ?? periodo });
    // preset escolhido descarta o intervalo; troca de aba/contas mantém
    const de = o.de ?? (o.periodo ? undefined : range?.since);
    const ate = o.ate ?? (o.periodo ? undefined : range?.until);
    if (de && ate) { p.set("de", de); p.set("ate", ate); }
    const c = o.contas ?? selecionadas;
    if (c.length) p.set("contas", c.join(","));
    const cs = o.campanhas ?? campanhas, js = o.conjuntos ?? conjuntos;
    if (cs.length) p.set("campanhas", cs.join(","));
    if (js.length) p.set("conjuntos", js.join(","));
    return `/campanhas?${p}`;
  };
  const go = (o: Go) => { if (o.aba && o.aba !== level) setSelAd([]); router.push(url(o)); };

  // memória entre visitas (como a referência): restaura quando a URL vem limpa, grava a cada mudança
  useEffect(() => {
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* acesso bloqueado */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
    setSalvas(loadVisoes(store));
    const m = lerMemoria(store);
    if (m.status) setF((x) => ({ ...x, status: m.status! }));
    if (semParams && ((m.contas?.length ?? 0) > 0 || (m.periodo && m.periodo !== PERIODO_PADRAO) || (m.aba && m.aba !== "campaign")))
      router.replace(url({ contas: (m.contas ?? []).filter((id) => contas.some((c) => c.id === id)), periodo: m.periodo, aba: m.aba }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- só na montagem
  const montado = useRef(false);
  useEffect(() => {
    if (!montado.current) { montado.current = true; return; } // não grava o estado inicial por cima da memória antes de restaurar
    try { salvarMemoria(window.localStorage, { contas: selecionadas, periodo, aba: level, status: f.status }); } catch { /* acesso bloqueado */ }
  }, [selecionadas, periodo, level, f.status]);

  const ver = (r: Row) => {
    if (level === "campaign") { setSelCamp([r.id]); setSelConj([]); go({ aba: "adset", campanhas: [r.id], conjuntos: [] }); }
    else { setSelConj([r.id]); go({ aba: "ad", campanhas: selCamp, conjuntos: [r.id] }); }
  };
  const colunas = columnsFor(level, ver);
  const shown = useMemo(() => filtrar(rows, f), [rows, f]);
  const cont = useMemo(() => contagens(rows), [rows]);
  const reprovados = rows.filter((r) => r.effective === "DISAPPROVED").length;
  const set = (p: Partial<Filtros>) => setF({ ...f, ...p });
  const salvar = () => {
    const nome = window.prompt("Nome da visão:");
    if (nome) try { setSalvas(saveVisao(window.localStorage, nome, f)); } catch { /* acesso bloqueado */ }
  };
  const aplicarFonte = (n: Filtros) => {
    if (n.periodo !== periodo || n.contas.join() !== selecionadas.join()) go({ contas: n.contas, periodo: n.periodo, campanhas: [], conjuntos: [] });
  };
  const chip = (on: boolean) => cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-8", on ? "border-primary bg-primary-soft text-foreground" : "border-input text-muted-foreground hover:text-foreground");

  if (!contas.length) return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
      <h1 className="sr-only">Campanhas</h1>
      <div className="mb-6 rounded-2xl bg-gradient-to-br from-[#1877F2]/10 to-[#1877F2]/5 p-6"><Facebook className="size-16 text-link" /></div>
      <h3 className="mb-2 text-xl font-semibold">Nenhum perfil conectado</h3>
      <p className="mb-8 max-w-md text-muted-foreground">Conecte seu perfil do Facebook para importar automaticamente suas contas de anúncio e gerenciá-las de forma centralizada.</p>
      <Link href="/conexoes" className={buttonVariants({ size: "lg", className: "gap-2 bg-[#1877F2] text-white hover:bg-[#166FE5]" })}><Facebook className="size-5" />Conectar com Facebook</Link>
    </div>
  );

  const abas: { l: Level; icon: typeof IconFolder; label: string; n: number; limpar: () => void }[] = [
    { l: "campaign", icon: IconFolder, label: "Campanhas", n: selCamp.length, limpar: () => { setSelCamp([]); setSelConj([]); if (level !== "campaign") go({ campanhas: [], conjuntos: [] }); } },
    { l: "adset", icon: IconLayoutGrid, label: selCamp.length ? `Conjuntos de ${plural(selCamp.length, "campanha", "campanhas")}` : "Conjuntos", n: selConj.length, limpar: () => { setSelConj([]); if (level === "ad") go({ conjuntos: [] }); } },
    { l: "ad", icon: IconBrowserCheck, label: selConj.length ? `Anúncios de ${plural(selConj.length, "conjunto", "conjuntos")}` : selCamp.length ? `Anúncios de ${plural(selCamp.length, "campanha", "campanhas")}` : "Anúncios", n: selAd.length, limpar: () => setSelAd([]) },
  ];
  // a seleção de campanhas/conjuntos também filtra as abas seguintes e sobrevive aos filtros;
  // a ação em massa só pega as marcadas que o filtro atual ainda mostra
  const escolhidas = shown.filter((r) => sel.includes(r.id) && r.canAct);
  const massa = "h-7 text-xs [&_svg]:mr-1 [&_svg]:size-3";
  const abrirMassa = () => {
    const porConta = new Map<string, string[]>();
    for (const r of rows.filter((x) => sel.includes(x.id))) porConta.set(r.fbAccount, [...(porConta.get(r.fbAccount) ?? []), r.id]);
    for (const [fb, ids] of porConta) window.open(gerenciador(level, fb, ids), "_blank", "noopener");
  };
  const Icone = abas.find((a) => a.l === level)!.icon;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card max-md:-mx-1">
      <h1 className="sr-only">Campanhas</h1>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <p data-numeros className="min-w-0 text-[13px] text-muted-foreground">{totals.campaign} campanhas • {totals.adset} conjuntos • {totals.ad} anúncios</p>
        <div className="flex flex-wrap items-center gap-2">
          {at.pending && <span className="flex items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground"><IconLoader2 className="size-3 animate-spin" />Atualizando…</span>}
          <DuplicacoesButton itens={duplicacoes} />
          <AtualizarButton {...at} />
          {/* extra do AdsForge (a referência não tem): decisão do dono */}
          <Link href="/metricas" className={buttonVariants({ variant: "outline", size: "sm" })}>Métricas</Link>
          <Link href="/criar-campanha" className={buttonVariants({ size: "sm", className: "h-9 gap-2" })}><IconPlus className="size-4" />Nova Campanha</Link>
        </div>
      </div>

      <div className="border-b border-border px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-[280px]">
            <AccountPicker placeholder="Selecionar contas" hideSelectAll accounts={contas} selected={contasSel} onChange={(c) => { setContasSel(c); setSelCamp([]); setSelConj([]); go({ contas: c, campanhas: [], conjuntos: [] }); }} />
          </div>
          <div className="hidden h-6 w-px bg-border sm:block" />
          <PeriodPicker periodo={periodo} range={range} onPreset={(p) => go({ periodo: p })} onRange={(de, ate) => go({ de, ate })} />
          <StatusFilter value={f.status} onChange={(s) => set({ status: s })} />
          <div className="hidden flex-1 sm:block" />
          <div className="relative w-full sm:w-auto">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Buscar por nome, ID ou conta..." aria-label="Buscar por nome, ID ou conta"
              className="h-9 w-full rounded-md border border-input bg-secondary py-1 pl-9 pr-3 text-sm outline-none transition-[color,box-shadow] placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:h-11 max-md:text-base sm:w-[240px] 2xl:w-[320px]" />
          </div>
        </div>
      </div>

      {errors.length > 0 && (
        <div className="border-b border-border bg-destructive/5 px-6 py-3">
          <div role="alert" className="grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <IconAlertCircle className="size-4 translate-y-0.5" />
            <p className="col-start-2 text-sm font-medium">Erro ao carregar dados</p>
            <div className="col-start-2 mt-1 flex items-center justify-between text-sm text-destructive/90">
              <span>{errors.join(" · ")}</span>
              <Button type="button" variant="outline" size="sm" className="ml-4 h-7 text-xs" onClick={at.atualizar}><IconRefresh className="mr-1 size-3" />Tentar novamente</Button>
            </div>
          </div>
        </div>
      )}

      <div className="border-b border-border px-4 py-2 sm:px-6">
        <div role="tablist" className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-[10px] bg-muted p-[3px]">
          {abas.map(({ l, icon: Icon, label, n, limpar }) => {
            const ativa = level === l;
            const abrir = () => go({ aba: l, campanhas: selCamp, conjuntos: selConj });
            return (
              <div key={l} role="tab" tabIndex={0} aria-selected={ativa} onClick={abrir} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(); } }}
                className={cn("flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:h-9",
                  ativa ? "bg-popover text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground", !ativa && n > 0 && "ring-1 ring-primary/30")}>
                <Icon className="size-4 shrink-0" />
                <span className="max-w-[220px] truncate">{label}</span>
                {n > 0 && (
                  <span className="flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    {plural(n, "selecionado", "selecionados")}
                    <button type="button" aria-label="Remover seleção" onClick={(e) => { e.stopPropagation(); limpar(); }} className="cursor-pointer rounded p-0.5 hover:bg-primary/20"><IconX className="size-3" /></button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* extras do AdsForge sem par na referência: visões, só reprovados e visões salvas */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-border px-4 py-2 text-xs max-md:[scrollbar-width:none] sm:flex-wrap sm:px-6">
        <span className="shrink-0 text-xs font-medium text-subtle-foreground">Visões</span>
        {VISOES.map((v) => (
          <button key={v.id} type="button" aria-pressed={f.visao === v.id} onClick={() => set({ visao: v.id })} className={chip(f.visao === v.id)}>
            {v.label} <span className="text-subtle-foreground tabular-nums">{cont[v.id]}</span>
          </button>
        ))}
        {salvas.map((s) => (
          <button key={s.name} type="button" onClick={() => { setF(s.filtros); aplicarFonte(s.filtros); }} className={chip(false)}>
            <IconBookmark className="size-3" /> {s.name} <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{filtrar(rows, s.filtros).length}</span>
          </button>
        ))}
        <Button type="button" variant="ghost" size="sm" onClick={salvar}><IconBookmark /> Salvar visão</Button>
        <label className="ml-2 flex shrink-0 items-center gap-2 text-sm whitespace-nowrap"><input type="checkbox" checked={f.reprovados} onChange={(e) => set({ reprovados: e.target.checked })} /> Só reprovados</label>
        {reprovados > 0 && <span className="text-destructive">{reprovados} {reprovados === 1 ? "item reprovado" : "itens reprovados"}; o motivo aparece embaixo do nome.</span>}
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col transition-opacity duration-150", at.pending && "opacity-50")}>
        <DataTable id={`campanhas-${level}`} columns={colunas} rows={shown} rowKey={(r) => r.id} selectable selected={sel} onSelectedChange={setSel} bare
          cartao={{ topo: ["chave", "nome", "acoes"], campos: level === "ad" ? ["veiculacao", "gasto", "ctr"] : ["veiculacao", "orcamento", "gasto"] }}
          // ações em massa da referência, à esquerda do Colunas (só com conta escolhida e linhas marcadas)
          toolbar={sel.length > 0 && selecionadas.length > 0 && <div className="flex flex-wrap items-center gap-1">
            {escolhidas.length > 0 && <>
              {emMassa && <IconLoader2 className="mx-1 size-3.5 animate-spin text-muted-foreground" />}
              <Button type="button" variant="outline" size="sm" className={massa} disabled={emMassa} onClick={() => executar("ativar", escolhidas, { confirmText: `Ativar ${escolhidas.length} item(ns)? Eles voltam a gastar orçamento.` })}><IconPlayerPlay />Ativar</Button>
              <Button type="button" variant="outline" size="sm" className={massa} disabled={emMassa} onClick={() => executar("pausar", escolhidas)}><IconPlayerPause />Pausar</Button>
              {level !== "ad" && <OrcamentoMassa alvo={escolhidas} disabled={emMassa} className={massa} onAplicar={(orcamento, aplicaveis) => executar("orcamento", aplicaveis, { orcamento, ignorados: escolhidas.length - aplicaveis.length })} />}
              <Button type="button" variant="outline" size="sm" className={cn(massa, "text-destructive hover:text-destructive")} disabled={emMassa} onClick={() => executar("excluir", escolhidas, { confirmText: `Excluir ${escolhidas.length} item(ns) na Meta? Isso não pode ser desfeito.` })}><IconTrash />Excluir</Button>
              <div className="mx-1 h-4 w-px bg-border" />
              {level === "campaign" && <Button type="button" variant="outline" size="sm" className={massa} disabled={emMassa} onClick={() => executar("duplicar", escolhidas, { confirmText: `Duplicar ${escolhidas.length} campanha(s) com tudo dentro? As cópias nascem pausadas.` })}><IconCopy />Duplicar</Button>}
            </>}
            <Button type="button" variant="outline" size="sm" className={massa} title="Copia os nomes selecionados separados por vírgula, prontos pra colar no tracker"
              onClick={() => { const ns = rows.filter((r) => sel.includes(r.id)).map((r) => r.name); copiar(ns.join(", "), ns.length === 1 ? "1 nome copiado" : `${ns.length} nomes copiados`); }}><IconClipboardCopy />Copiar nomes</Button>
            <Button type="button" variant="outline" size="sm" className={cn(massa, "border-blue-500/20 bg-blue-500/5 text-blue-600 hover:bg-blue-500/10")} onClick={abrirMassa}><IconExternalLink />Abrir no gerenciador</Button>
          </div>}
          empty={
            <span className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-muted-foreground">
              <Icone className="size-8 text-muted-foreground/50" />
              <span className="flex flex-col gap-1">
                <span className="font-medium">{level === "campaign" ? "Nenhuma campanha encontrada" : level === "adset" ? "Nenhum conjunto encontrado" : "Nenhum anúncio encontrado"}</span>
                <span className="text-xs">Tente ajustar os filtros ou criar um novo item</span>
              </span>
            </span>
          } />
      </div>
    </section>
  );
}
