"use client";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/app/data-table";
import { Facebook } from "@/components/app/facebook-icon";
import { Tip } from "@/components/tip";
import { IconAlertCircle, IconBookmark, IconBrowserCheck, IconCopy, IconExternalLink, IconFolder, IconLayoutGrid, IconLoader2, IconPlayerPause, IconPlayerPlay, IconPlus, IconRefresh, IconSearch, IconTrash, IconX } from "@/components/icons/tabler";
import { IconClipboardCopy, IconDotsVertical, IconEdit, IconPencil } from "@/components/icons/tabler-campaigns";
import { Button, buttonVariants } from "@/components/ui/button";
import { bucketOf, viewCounts, DEFAULT_FILTERS, filterRows, readMemory, loadViews, DEFAULT_PERIOD, saveMemory, saveView, VIEWS, type Filters, type CampaignPeriod, type SavedView } from "@/lib/campaigns";
import type { BudgetKind } from "@/lib/meta/manage";
import { cn } from "@/lib/utils";
import { AccountPicker, popupBox } from "../criar-campanha/steps/account-picker";
import { Switch } from "../criar-campanha/steps/ui";
import type { AccountOpt } from "../criar-campanha/types";
import { RefreshButton, DuplicationsButton, PeriodPicker, StatusFilter, useRefresh, DeliveryStatus, type Duplication } from "./filters-ui";
import { bulkAction, deleteObject, duplicateCampaign, setBudget, setStatus } from "./actions";
import { summarizeBulk, type BulkActionKind, type BudgetAdjustment, type ItemResult } from "./bulk";

export type Metrics = Record<
  "reach" | "ctr" | "clicks" | "linkClicks" | "cpcLink" | "frequency" | "uniqueClicks" | "outbound" | "cpOutbound" | "pageView" | "cpPageView" | "viewContent" | "cpViewContent"
  | "addToCart" | "cpAddToCart" | "checkout" | "cpCheckout" | "paymentInfo" | "cpPaymentInfo" | "purchase" | "cpPurchase" | "purchaseValue" | "roas" | "lead" | "cpLead", number>;
export type Row = {
  id: string; accountId: string; fbAccount: string; accountName: string; currency: string; name: string; status: string; effective: string; canAct: boolean;
  objective: string | null; thumb: string | null;
  budgetKind: BudgetKind | null; budgetAmount: number; budgetInherited: string; bidMain: string; bidSub: string;
  spend: number; impressions: number; m: Metrics; reasons: string[];
};
type Level = "campaign" | "adset" | "ad";
type R = { ok: true } | { ok: false; error: string };

const int = (v: number) => new Intl.NumberFormat("pt-BR").format(v);
const money = (v: number, cur: string) => { try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v); } catch { return `${v.toFixed(2)} ${cur}`; } };
const num = "tabular-nums text-muted-foreground"; // the reference's metric cells
// the reference's width: there minWidth goes on the cell with the padding inside; here it subtracts the DataTable's px-3 (24px)
const W = (w: number, c: ReactNode) => <div style={{ minWidth: Math.max(0, w - 24) }}>{c}</div>;

// tip of the Activate/Pause switch per status (texts from the reference)
const STATUS_TIP: Record<string, string> = {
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
// Ads Manager link like the reference (edit = /edit)
const managerUrl = (level: Level, fbAccount: string, ids: string[], edit = false) =>
  `https://business.facebook.com/adsmanager/manage/${PATH[level][0]}${edit ? "/edit" : ""}?act=${fbAccount}&selected_${PATH[level][1]}_ids=${ids.join(",")}`;
const copyText = (t: string, ok: string) => navigator.clipboard.writeText(t).then(() => toast.success(ok), () => toast.error("Não foi possível copiar"));
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

// runs the server actions in sequence and reports the first failure
function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fns: (() => Promise<R>)[], confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => {
      for (const f of fns) { const r = await f(); if (!r.ok) { toast.error(r.error); break; } }
      router.refresh();
    });
  };
  return { pending, run };
}

// small batches: each call finishes well before the platform timeout and the summary gathers what already came back
const BATCH_SIZE = 20;
function useBulk(level: Level) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const execute = (action: BulkActionKind, targets: Row[], o: { confirmText?: string; budget?: BudgetAdjustment; skipped?: number } = {}) => {
    if (!targets.length || (o.confirmText && !window.confirm(o.confirmText))) return;
    start(async () => {
      const results: ItemResult[] = [];
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        const items = targets.slice(i, i + BATCH_SIZE).map((r) => ({ accountId: r.accountId, id: r.id, level }));
        const r = await bulkAction({ action, items, confirm: !!o.confirmText, budget: o.budget })
          .catch(() => ({ ok: false as const, error: `A conexão caiu no lote; ${targets.length - i} item(ns) podem não ter sido processados. Atualize e confira.` }));
        if (!r.ok) { toast.error(r.error); break; }
        results.push(...r.results);
      }
      if (results.length) {
        const { ok, failures } = summarizeBulk(results);
        const name = new Map(targets.map((r) => [r.id, r.name]));
        const extra = o.skipped ? ` · ${plural(o.skipped, "ignorado sem orçamento próprio", "ignorados sem orçamento próprio")}` : "";
        if (!failures) toast.success(`${plural(ok, "item concluído", "itens concluídos")}${extra}`);
        else toast.error(`${ok} ok, ${plural(failures, "falha", "falhas")}${extra}`, { description: results.filter((r) => !r.ok).slice(0, 3).map((r) => `${name.get(r.id) ?? r.id}: ${r.error}`).join(" · ") });
      }
      router.refresh();
    });
  };
  return { pending, execute };
}

function BulkBudget({ targets, disabled, className, onApply }: { targets: Row[]; disabled: boolean; className: string; onApply: (a: BudgetAdjustment, eligible: Row[]) => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<BudgetAdjustment["mode"]>("percentual");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const eligible = targets.filter((r) => r.budgetKind);
  const currencies = new Set(eligible.map((r) => r.currency));
  const apply = () => {
    const v = Number(value.replace(",", "."));
    if (mode === "valor" && (!Number.isFinite(v) || v < 1)) return setError("Orçamento mínimo: 1");
    if (mode === "percentual" && (!Number.isFinite(v) || v === 0 || v < -90 || v > 1000)) return setError("Use de -90% a +1000%, diferente de zero");
    setOpen(false);
    onApply(mode === "valor" ? { mode, value: v } : { mode, percent: v }, eligible);
  };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); if (o) { setValue(""); setError(null); } }}>
      <Popover.Trigger disabled={disabled || !eligible.length} title={eligible.length ? undefined : "Nenhum item selecionado tem orçamento próprio"}
        render={<Button type="button" variant="outline" size="sm" className={className} />}><IconPencil />Orçamento</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6} className="z-50">
          <Popover.Popup initialFocus={input} className={cn(popupBox, "w-80")} onKeyDown={(e) => { if (e.key === "Enter" && e.target === input.current) { e.preventDefault(); apply(); } }}>
            <div className="border-b border-border px-4 py-3">
              <p className="text-sm font-medium">Alterar orçamento</p>
              <p className="text-xs text-muted-foreground">
                {plural(eligible.length, "item com orçamento próprio", "itens com orçamento próprio")}
                {targets.length > eligible.length && ` · ${targets.length - eligible.length} sem (ficam de fora)`}
              </p>
            </div>
            <div className="space-y-2 px-4 py-3">
              <div className="flex gap-1 rounded-md bg-muted p-0.5">
                {(["percentual", "valor"] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setError(null); }}
                    className={cn("flex-1 cursor-pointer rounded px-2 py-1 text-xs", mode === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    {m === "percentual" ? "Ajustar em %" : "Valor fixo"}
                  </button>
                ))}
              </div>
              <input ref={input} type="number" step={mode === "valor" ? "0.01" : "1"} value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error}
                aria-label={mode === "valor" ? "Novo orçamento" : "Percentual"} placeholder={mode === "valor" ? "Ex.: 50" : "Ex.: 20 ou -15"}
                className="h-9 w-full rounded-md border border-input bg-input/30 px-3 py-1 text-left text-base tabular-nums shadow-xs outline-none [appearance:textfield] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
              <p className="text-[11px] text-muted-foreground">
                {mode === "valor"
                  ? `Mantém o tipo (diário ou vitalício) de cada item${currencies.size > 1 ? "; o valor vale na moeda de cada conta" : ""}.`
                  : "Parte do orçamento atual na Meta; nunca fica abaixo de 1 na moeda da conta."}
              </p>
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="button" size="sm" onClick={apply}>Aplicar</Button>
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
  const display = kind ? money(row.budgetAmount, row.currency) : row.budgetInherited || "—";
  const sub = kind && <p className="text-[11px] text-muted-foreground">{kind === "daily" ? "por dia" : "Total"}</p>;
  if (!kind || !row.canAct) return <div className="text-right"><p className="font-medium tabular-nums">{display}</p>{sub}</div>;
  const close = () => { setOpen(false); setError(null); };
  const save = () => {
    const v = Number(value.replace(",", "."));
    if (!Number.isFinite(v) || v < 1) return setError("Orçamento mínimo: 1");
    if (v === row.budgetAmount) return close();
    close();
    start(async () => {
      const r = await setBudget(row.accountId, level, row.id, kind, v);
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });
  };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { if (o) { setValue(String(row.budgetAmount)); setError(null); setOpen(true); } else close(); }}>
      <Popover.Trigger disabled={pending} title="Clique para editar o orçamento" className={cn("group/budget -mx-1 w-full cursor-pointer rounded px-1 text-right hover:bg-accent/50 focus:outline-none focus:ring-1 focus:ring-ring", pending && "cursor-wait opacity-60")}>
        <div className="flex items-center justify-end gap-1">
          <span className="font-medium tabular-nums">{display}</span>
          {pending ? <IconLoader2 className="size-3 animate-spin text-muted-foreground" /> : <IconPencil className="size-3 text-muted-foreground opacity-0 transition-opacity group-hover/budget:opacity-100" />}
        </div>
        {sub}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Popover.Popup initialFocus={input} className={cn(popupBox, "w-80")} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }}>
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
              <Button type="button" variant="ghost" size="sm" onClick={close}>Cancelar</Button>
              <Button type="button" size="sm" onClick={save}>Salvar</Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function RowMenu({ r, level, onView }: { r: Row; level: Level; onView?: () => void }) {
  const { pending, run } = useRun();
  const on = r.effective === "ACTIVE";
  // gap-2 + mr-2 and gray icon like the reference's DropdownMenuItem (down to the Delete trash icon)
  const item = "flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:opacity-50 [&_svg]:mr-2 [&_svg]:size-4 [&_svg]:text-muted-foreground";
  const open = (edit?: boolean) => window.open(managerUrl(level, r.fbAccount, [r.id], edit), "_blank", "noopener");
  return (
    <Menu.Root>
      <Menu.Trigger render={<Button variant="ghost" size="icon" className="size-8 opacity-0 transition-opacity group-hover/linha:opacity-100 data-[popup-open]:opacity-100 focus-visible:opacity-100" aria-label="Ações" />}>
        {pending ? <IconLoader2 className="size-4 animate-spin" /> : <IconDotsVertical className="size-4" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className={cn(popupBox, "w-48 p-1")}>
            {onView && <Menu.Item className={item} onClick={onView}><IconLayoutGrid />{level === "campaign" ? "Ver Conjuntos" : "Ver Anúncios"}</Menu.Item>}
            <Menu.Item className={item} onClick={() => open()}><IconExternalLink />Abrir no gerenciador</Menu.Item>
            <Menu.Item className={item} onClick={() => copyText(r.name, "Copiado")}><IconClipboardCopy />Copiar nome</Menu.Item>
            {r.canAct && <>
              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
              {/* activating asks for confirmation: it starts spending again (AdsForge safety) */}
              <Menu.Item className={item} disabled={pending} onClick={() => run([() => setStatus(r.accountId, level, r.id, on ? "PAUSED" : "ACTIVE")], on ? undefined : `Ativar “${r.name}”? Ele volta a gastar orçamento.`)}>
                {on ? <><IconPlayerPause />Pausar</> : <><IconPlayerPlay />Ativar</>}
              </Menu.Item>
              <Menu.Item className={item} onClick={() => open(true)}><IconEdit />Editar</Menu.Item>
              {level === "campaign" && <Menu.Item className={item} disabled={pending} onClick={() => run([() => duplicateCampaign(r.accountId, r.id)], `Duplicar “${r.name}” com tudo dentro? A cópia nasce pausada.`)}><IconCopy />Duplicar</Menu.Item>}
              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
              <Menu.Item className={cn(item, "text-destructive")} disabled={pending} onClick={() => run([() => deleteObject(r.accountId, level, r.id)], `Excluir “${r.name}” na Meta? Isso não pode ser desfeito.`)}><IconTrash />Excluir</Menu.Item>
            </>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function StatusSwitch({ r, level }: { r: Row; level: Level }) {
  const { pending, run } = useRun();
  const on = r.effective === "ACTIVE";
  const canToggle = r.canAct && (on || r.effective === "PAUSED");
  return (
    <Tip delay={300} text={STATUS_TIP[r.effective] ?? STATUS_TIP.ACTIVE} className="max-w-[260px] text-center">
      <span className="inline-flex items-center">
        <Switch on={on} label={on ? "Pausar" : "Ativar"} disabled={!canToggle || pending}
          onChange={(v) => run([() => setStatus(r.accountId, level, r.id, v ? "ACTIVE" : "PAUSED")], v ? `Ativar “${r.name}”? Ele volta a gastar orçamento.` : undefined)} />
      </span>
    </Tip>
  );
}

const nameButton = "block max-w-full cursor-pointer truncate text-left font-medium text-foreground transition-colors hover:text-primary hover:underline";

// the reference's 22 extra metrics, in the same order (all visible)
const EXTRAS: [keyof Metrics, string, "int" | "money" | "freq" | "roas", number][] = [
  ["linkClicks", "Cliques no Link", "int", 110], ["cpcLink", "CPC do Link", "money", 110], ["frequency", "Frequência", "freq", 90], ["uniqueClicks", "Cliques únicos", "int", 110],
  ["outbound", "Cliques de saída", "int", 120], ["cpOutbound", "Custo por clique de saída", "money", 130], ["pageView", "Page Views", "int", 110], ["cpPageView", "Custo por Page View", "money", 130],
  ["viewContent", "Visualização de conteúdo", "int", 130], ["cpViewContent", "Custo por View Content", "money", 140], ["addToCart", "Add to Cart", "int", 110], ["cpAddToCart", "Custo por Add to Cart", "money", 130],
  ["checkout", "Checkout iniciado", "int", 140], ["cpCheckout", "Custo por Checkout", "money", 130], ["paymentInfo", "Add Payment Info", "int", 130], ["cpPaymentInfo", "Custo por Add Payment Info", "money", 150],
  ["purchase", "Vendas", "int", 100], ["cpPurchase", "Custo por Venda", "money", 130], ["purchaseValue", "Valor de Vendas", "money", 130], ["roas", "ROAS", "roas", 90],
  ["lead", "Cadastros", "int", 100], ["cpLead", "Custo por Cadastro", "money", 130],
];

function columnsFor(level: Level, view: (r: Row) => void): Column<Row>[] {
  const metric = (id: string, header: string, get: (r: Row) => number, fmt: (v: number, r: Row) => string, w: number): Column<Row> => ({
    id, header, sortable: true, sortValue: get, cell: (r) => W(w, <span className={num}>{fmt(get(r), r)}</span>),
  });
  const fmts = { int: (v: number) => int(v), money: (v: number, r: Row) => money(v, r.currency), freq: (v: number) => (v > 0 ? v.toFixed(2) : "—"), roas: (v: number) => (v > 0 ? `${v.toFixed(2)}x` : "—") };
  const extras = EXTRAS.map(([k, h, f, w]) => metric(k, h, (r) => r.m[k], fmts[f], w));
  // the reference's ad sets and ads don't size these columns: TanStack's default 150 applies
  const wb = level === "campaign" ? 100 : 150;
  const spend = metric("gasto", "Gasto", (r) => r.spend, (v, r) => money(v, r.currency), wb);
  const impressions = metric("impressoes", "Impressões", (r) => r.impressions, int, wb);
  const ctr = metric("ctr", "CTR", (r) => r.m.ctr, (v) => `${v.toFixed(2)}%`, level === "campaign" ? 70 : 150);
  const reach = metric("alcance", "Alcance", (r) => r.m.reach, int, wb);
  const head = level === "campaign" ? "Campanha" : level === "adset" ? "Conjunto" : "Anúncio";
  return [
    { id: "chave", header: "", cell: (r) => W(56, <StatusSwitch r={r} level={level} />) },
    ...(level === "ad" ? [{ id: "previa", header: "", cell: (r: Row) => (
      <div className="size-10 overflow-hidden rounded-lg bg-muted ring-1 ring-border">{r.thumb && /* eslint-disable-line @next/next/no-img-element */ <img src={r.thumb} alt="" loading="lazy" className="size-full object-cover" />}</div>
    ) } satisfies Column<Row>] : []),
    {
      id: "nome", header: head, sortable: true, sortValue: (r) => r.name,
      cell: (r) => (
        <div className="w-[256px] min-w-0">
          {level === "ad" ? <p className="truncate font-medium">{r.name}</p> : <button type="button" onClick={() => view(r)} className={nameButton}>{r.name}</button>}
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{r.accountName}</p>
          {r.reasons.length > 0 && <ul className="mt-1 list-disc whitespace-normal pl-4 text-xs text-destructive">{r.reasons.map((m) => <li key={m}>{m}</li>)}</ul>}
        </div>
      ),
    },
    { id: "id", header: "ID", defaultVisible: false, cell: (r) => W(180, <span className="font-mono text-xs text-muted-foreground">{r.id}</span>) },
    { id: "veiculacao", header: "Veiculação", sortable: true, sortValue: (r) => bucketOf(r.effective), cell: (r) => W(160, <DeliveryStatus b={bucketOf(r.effective)} />) },
    ...(level === "campaign" ? [{ id: "objetivo", header: "Objetivo", sortable: true, sortValue: (r: Row) => r.objective ?? "", cell: (r: Row) => W(120, <span className="text-sm text-muted-foreground">{r.objective?.replace("OUTCOME_", "").replace(/_/g, " ").toLowerCase() || "—"}</span>) } satisfies Column<Row>] : []),
    ...(level !== "ad" ? [
      { id: "orcamento", header: "Orçamento", sortable: true, sortValue: (r: Row) => r.budgetAmount, cell: (r: Row) => W(110, <BudgetEdit row={r} level={level} />) } satisfies Column<Row>,
      // shortcut: read-only bid (text from the reference); editing strategy/amount needs a new setBid action
      { id: "lance", header: "Lance", sortable: true, sortValue: (r: Row) => r.bidSub, cell: (r: Row) => W(150, <div className="text-right"><p className="font-medium tabular-nums">{r.bidMain || r.bidSub || "—"}</p>{r.bidMain && r.bidSub && <p className="text-[11px] text-muted-foreground">{r.bidSub}</p>}</div>) } satisfies Column<Row>,
    ] : []),
    ...(level === "ad"
      ? [spend, impressions, metric("cliques", "Cliques", (r) => r.m.clicks, int, 150), ctr]
      : level === "adset" ? [spend, reach, impressions] : [spend, reach, impressions, ctr]),
    ...extras,
    { id: "acoes", header: "", cell: (r) => <RowMenu r={r} level={level} onView={level === "ad" ? undefined : () => view(r)} /> },
  ];
}

// local state that follows the prop again when the URL changes (back/forward, restored memory)
function useMirror(v: string[]): [string[], (x: string[]) => void] {
  const [x, setX] = useState(v);
  const [base, setBase] = useState(v.join());
  if (base !== v.join()) { setBase(v.join()); setX(v); }
  return [x, setX];
}

export function CampaignsView({ rows, level, period, accounts, selectedAccounts, totals, errors, range, duplications, campaigns, adSets, noParams }: {
  rows: Row[]; level: Level; period: CampaignPeriod; range: { since: string; until: string } | null; duplications: Duplication[]; accounts: AccountOpt[]; selectedAccounts: string[];
  totals: Record<Level, number>; errors: string[]; campaigns: string[]; adSets: string[]; noParams?: boolean;
}) {
  const router = useRouter();
  const at = useRefresh();
  const { pending: bulkPending, execute } = useBulk(level);
  const [f, setF] = useState<Filters>({ ...DEFAULT_FILTERS, periodo: period, contas: selectedAccounts });
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  // selection of each tab; the campaigns/ad sets one filters the following tabs (goes into the URL only when switching tabs)
  const [selCamp, setSelCamp] = useMirror(campaigns);
  const [selAdSet, setSelAdSet] = useMirror(adSets);
  const [accountsSel, setAccountsSel] = useMirror(selectedAccounts); // checks immediately; the URL confirms when the server responds
  const [selAd, setSelAd] = useState<string[]>([]);
  const sel = level === "campaign" ? selCamp : level === "adset" ? selAdSet : selAd;
  const setSel = level === "campaign" ? setSelCamp : level === "adset" ? setSelAdSet : setSelAd;

  type Go = { tab?: Level; accounts?: string[]; period?: string; from?: string; to?: string; campaigns?: string[]; adSets?: string[] };
  const url = (o: Go) => {
    const p = new URLSearchParams({ aba: o.tab ?? level, periodo: o.period ?? period });
    // a chosen preset discards the range; switching tab/accounts keeps it
    const from = o.from ?? (o.period ? undefined : range?.since);
    const to = o.to ?? (o.period ? undefined : range?.until);
    if (from && to) { p.set("de", from); p.set("ate", to); }
    const c = o.accounts ?? selectedAccounts;
    if (c.length) p.set("contas", c.join(","));
    const cs = o.campaigns ?? campaigns, js = o.adSets ?? adSets;
    if (cs.length) p.set("campanhas", cs.join(","));
    if (js.length) p.set("conjuntos", js.join(","));
    return `/campanhas?${p}`;
  };
  const go = (o: Go) => { if (o.tab && o.tab !== level) setSelAd([]); router.push(url(o)); };

  // memory between visits (like the reference): restores when the URL comes clean, saves on every change
  useEffect(() => {
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* access blocked */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
    setSavedViews(loadViews(store));
    const m = readMemory(store);
    if (m.status) setF((x) => ({ ...x, status: m.status! }));
    if (noParams && ((m.contas?.length ?? 0) > 0 || (m.periodo && m.periodo !== DEFAULT_PERIOD) || (m.aba && m.aba !== "campaign")))
      router.replace(url({ accounts: (m.contas ?? []).filter((id) => accounts.some((c) => c.id === id)), period: m.periodo, tab: m.aba }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- on mount only
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; } // don't write the initial state over the memory before restoring
    try { saveMemory(window.localStorage, { contas: selectedAccounts, periodo: period, aba: level, status: f.status }); } catch { /* access blocked */ }
  }, [selectedAccounts, period, level, f.status]);

  const view = (r: Row) => {
    if (level === "campaign") { setSelCamp([r.id]); setSelAdSet([]); go({ tab: "adset", campaigns: [r.id], adSets: [] }); }
    else { setSelAdSet([r.id]); go({ tab: "ad", campaigns: selCamp, adSets: [r.id] }); }
  };
  const columns = columnsFor(level, view);
  const shown = useMemo(() => filterRows(rows, f), [rows, f]);
  const counts = useMemo(() => viewCounts(rows), [rows]);
  const rejected = rows.filter((r) => r.effective === "DISAPPROVED").length;
  const set = (p: Partial<Filters>) => setF({ ...f, ...p });
  const save = () => {
    const name = window.prompt("Nome da visão:");
    if (name) try { setSavedViews(saveView(window.localStorage, name, f)); } catch { /* access blocked */ }
  };
  const applySource = (n: Filters) => {
    if (n.periodo !== period || n.contas.join() !== selectedAccounts.join()) go({ accounts: n.contas, period: n.periodo, campaigns: [], adSets: [] });
  };
  const chip = (on: boolean) => cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-8", on ? "border-primary bg-primary-soft text-foreground" : "border-input text-muted-foreground hover:text-foreground");

  if (!accounts.length) return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
      <h1 className="sr-only">Campanhas</h1>
      <div className="mb-6 rounded-2xl bg-gradient-to-br from-[#1877F2]/10 to-[#1877F2]/5 p-6"><Facebook className="size-16 text-link" /></div>
      <h3 className="mb-2 text-xl font-semibold">Nenhum perfil conectado</h3>
      <p className="mb-8 max-w-md text-muted-foreground">Conecte seu perfil do Facebook para importar automaticamente suas contas de anúncio e gerenciá-las de forma centralizada.</p>
      <Link href="/conexoes" className={buttonVariants({ size: "lg", className: "gap-2 bg-[#1877F2] text-white hover:bg-[#166FE5]" })}><Facebook className="size-5" />Conectar com Facebook</Link>
    </div>
  );

  const tabs: { l: Level; icon: typeof IconFolder; label: string; n: number; clear: () => void }[] = [
    { l: "campaign", icon: IconFolder, label: "Campanhas", n: selCamp.length, clear: () => { setSelCamp([]); setSelAdSet([]); if (level !== "campaign") go({ campaigns: [], adSets: [] }); } },
    { l: "adset", icon: IconLayoutGrid, label: selCamp.length ? `Conjuntos de ${plural(selCamp.length, "campanha", "campanhas")}` : "Conjuntos", n: selAdSet.length, clear: () => { setSelAdSet([]); if (level === "ad") go({ adSets: [] }); } },
    { l: "ad", icon: IconBrowserCheck, label: selAdSet.length ? `Anúncios de ${plural(selAdSet.length, "conjunto", "conjuntos")}` : selCamp.length ? `Anúncios de ${plural(selCamp.length, "campanha", "campanhas")}` : "Anúncios", n: selAd.length, clear: () => setSelAd([]) },
  ];
  // the campaigns/ad sets selection also filters the following tabs and survives the filters;
  // the bulk action only takes the checked ones the current filter still shows
  const chosen = shown.filter((r) => sel.includes(r.id) && r.canAct);
  const bulkBtn = "h-7 text-xs [&_svg]:mr-1 [&_svg]:size-3";
  const openBulkInManager = () => {
    const byAccount = new Map<string, string[]>();
    for (const r of rows.filter((x) => sel.includes(x.id))) byAccount.set(r.fbAccount, [...(byAccount.get(r.fbAccount) ?? []), r.id]);
    for (const [fb, ids] of byAccount) window.open(managerUrl(level, fb, ids), "_blank", "noopener");
  };
  const TabIcon = tabs.find((a) => a.l === level)!.icon;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card max-md:-mx-1">
      <h1 className="sr-only">Campanhas</h1>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <p data-numeros className="min-w-0 text-[13px] text-muted-foreground">{totals.campaign} campanhas • {totals.adset} conjuntos • {totals.ad} anúncios</p>
        <div className="flex flex-wrap items-center gap-2">
          {at.pending && <span className="flex items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground"><IconLoader2 className="size-3 animate-spin" />Atualizando…</span>}
          <DuplicationsButton items={duplications} />
          <RefreshButton {...at} />
          {/* AdsForge extra (the reference doesn't have it): owner's decision */}
          <Link href="/metricas" className={buttonVariants({ variant: "outline", size: "sm" })}>Métricas</Link>
          <Link href="/criar-campanha" className={buttonVariants({ size: "sm", className: "h-9 gap-2" })}><IconPlus className="size-4" />Nova Campanha</Link>
        </div>
      </div>

      <div className="border-b border-border px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-[280px]">
            <AccountPicker placeholder="Selecionar contas" hideSelectAll accounts={accounts} selected={accountsSel} onChange={(c) => { setAccountsSel(c); setSelCamp([]); setSelAdSet([]); go({ accounts: c, campaigns: [], adSets: [] }); }} />
          </div>
          <div className="hidden h-6 w-px bg-border sm:block" />
          <PeriodPicker period={period} range={range} onPreset={(p) => go({ period: p })} onRange={(from, to) => go({ from, to })} />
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
              <Button type="button" variant="outline" size="sm" className="ml-4 h-7 text-xs" onClick={at.refresh}><IconRefresh className="mr-1 size-3" />Tentar novamente</Button>
            </div>
          </div>
        </div>
      )}

      <div className="border-b border-border px-4 py-2 sm:px-6">
        <div role="tablist" className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-[10px] bg-muted p-[3px]">
          {tabs.map(({ l, icon: Icon, label, n, clear }) => {
            const active = level === l;
            const open = () => go({ tab: l, campaigns: selCamp, adSets: selAdSet });
            return (
              <div key={l} role="tab" tabIndex={0} aria-selected={active} onClick={open} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}
                className={cn("flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:h-9",
                  active ? "bg-popover text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground", !active && n > 0 && "ring-1 ring-primary/30")}>
                <Icon className="size-4 shrink-0" />
                <span className="max-w-[220px] truncate">{label}</span>
                {n > 0 && (
                  <span className="flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    {plural(n, "selecionado", "selecionados")}
                    <button type="button" aria-label="Remover seleção" onClick={(e) => { e.stopPropagation(); clear(); }} className="cursor-pointer rounded p-0.5 hover:bg-primary/20"><IconX className="size-3" /></button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* AdsForge extras with no counterpart in the reference: views, rejected only and saved views */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-border px-4 py-2 text-xs max-md:[scrollbar-width:none] sm:flex-wrap sm:px-6">
        <span className="shrink-0 text-xs font-medium text-subtle-foreground">Visões</span>
        {VIEWS.map((v) => (
          <button key={v.id} type="button" aria-pressed={f.visao === v.id} onClick={() => set({ visao: v.id })} className={chip(f.visao === v.id)}>
            {v.label} <span className="text-subtle-foreground tabular-nums">{counts[v.id]}</span>
          </button>
        ))}
        {savedViews.map((s) => (
          <button key={s.name} type="button" onClick={() => { setF(s.filtros); applySource(s.filtros); }} className={chip(false)}>
            <IconBookmark className="size-3" /> {s.name} <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{filterRows(rows, s.filtros).length}</span>
          </button>
        ))}
        <Button type="button" variant="ghost" size="sm" onClick={save}><IconBookmark /> Salvar visão</Button>
        <label className="ml-2 flex shrink-0 items-center gap-2 text-sm whitespace-nowrap"><input type="checkbox" checked={f.reprovados} onChange={(e) => set({ reprovados: e.target.checked })} /> Só reprovados</label>
        {rejected > 0 && <span className="text-destructive">{rejected} {rejected === 1 ? "item reprovado" : "itens reprovados"}; o motivo aparece embaixo do nome.</span>}
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col transition-opacity duration-150", at.pending && "opacity-50")}>
        <DataTable id={`campanhas-${level}`} columns={columns} rows={shown} rowKey={(r) => r.id} selectable selected={sel} onSelectedChange={setSel} bare
          mobileCard={{ top: ["chave", "nome", "acoes"], fields: level === "ad" ? ["veiculacao", "gasto", "ctr"] : ["veiculacao", "orcamento", "gasto"] }}
          // the reference's bulk actions, left of Columns (only with an account chosen and rows checked)
          toolbar={sel.length > 0 && selectedAccounts.length > 0 && <div className="flex flex-wrap items-center gap-1">
            {chosen.length > 0 && <>
              {bulkPending && <IconLoader2 className="mx-1 size-3.5 animate-spin text-muted-foreground" />}
              <Button type="button" variant="outline" size="sm" className={bulkBtn} disabled={bulkPending} onClick={() => execute("ativar", chosen, { confirmText: `Ativar ${chosen.length} item(ns)? Eles voltam a gastar orçamento.` })}><IconPlayerPlay />Ativar</Button>
              <Button type="button" variant="outline" size="sm" className={bulkBtn} disabled={bulkPending} onClick={() => execute("pausar", chosen)}><IconPlayerPause />Pausar</Button>
              {level !== "ad" && <BulkBudget targets={chosen} disabled={bulkPending} className={bulkBtn} onApply={(adjustment, eligible) => execute("orcamento", eligible, { budget: adjustment, skipped: chosen.length - eligible.length })} />}
              <Button type="button" variant="outline" size="sm" className={cn(bulkBtn, "text-destructive hover:text-destructive")} disabled={bulkPending} onClick={() => execute("excluir", chosen, { confirmText: `Excluir ${chosen.length} item(ns) na Meta? Isso não pode ser desfeito.` })}><IconTrash />Excluir</Button>
              <div className="mx-1 h-4 w-px bg-border" />
              {level === "campaign" && <Button type="button" variant="outline" size="sm" className={bulkBtn} disabled={bulkPending} onClick={() => execute("duplicar", chosen, { confirmText: `Duplicar ${chosen.length} campanha(s) com tudo dentro? As cópias nascem pausadas.` })}><IconCopy />Duplicar</Button>}
            </>}
            <Button type="button" variant="outline" size="sm" className={bulkBtn} title="Copia os nomes selecionados separados por vírgula, prontos pra colar no tracker"
              onClick={() => { const ns = rows.filter((r) => sel.includes(r.id)).map((r) => r.name); copyText(ns.join(", "), ns.length === 1 ? "1 nome copiado" : `${ns.length} nomes copiados`); }}><IconClipboardCopy />Copiar nomes</Button>
            <Button type="button" variant="outline" size="sm" className={cn(bulkBtn, "border-blue-500/20 bg-blue-500/5 text-blue-600 hover:bg-blue-500/10")} onClick={openBulkInManager}><IconExternalLink />Abrir no gerenciador</Button>
          </div>}
          empty={
            <span className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-muted-foreground">
              <TabIcon className="size-8 text-muted-foreground/50" />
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
