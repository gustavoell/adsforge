"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentType } from "react";
import { toast } from "sonner";
import { MultiSelect, type Option } from "@/components/app/multi-select";
import { IconCalendar, IconClock, IconDownload, IconEye, IconLoader2, IconPlus, IconRefresh, IconTrash, IconX } from "@/components/icons/tabler";
import { IconDotsVertical } from "@/components/icons/tabler-campaigns";
import { IconFileDescription } from "@/components/icons/tabler-reports";
import { Button } from "@/components/ui/button";
import { availableLabel, MAX_REPORT_ACCOUNTS, MAX_REPORT_DAYS, METRICS, periodLabel, addDays, STATUS, REPORT_TYPES, type MetricId, type ReportStatusId, type ReportTypeId } from "@/lib/reports";
import { cn } from "@/lib/utils";
import { deleteReport, generateReport } from "./actions";

type GeneratorKind = "mensal" | "semanal" | "personalizado";
type HistoryRow = { id: string; name: string; type: ReportTypeId; status: ReportStatusId; period: string; createdOn: string };
type DateRange = { desde: string; ate: string };

export const badgeBase = "inline-flex w-fit shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium";
const th = "h-10 whitespace-nowrap px-2 text-left align-middle font-medium text-foreground";
const menuItem = "relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50";
export const inputClass = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";

const GENERATOR_CARDS: { type: GeneratorKind; desc: string; icon: ComponentType<{ className?: string }>; background: string; color: string }[] = [
  { type: "mensal", desc: "Gerar para o mês atual", icon: IconCalendar, background: "bg-info/10", color: "text-info" },
  { type: "semanal", desc: "Última semana completa", icon: IconClock, background: "bg-success/10", color: "text-success" },
  { type: "personalizado", desc: "Escolher período e métricas", icon: IconFileDescription, background: "bg-warning/10", color: "text-warning" },
];

export function StatusBadge({ status }: { status: ReportStatusId }) {
  return (
    <span className={cn(badgeBase, STATUS[status].badge)}>
      {status === "processando" && <span className="mr-1 inline-block size-2 animate-pulse rounded-full bg-warning" />}
      {STATUS[status].label}
    </span>
  );
}

export function ReportsView({ accounts, history, total, today, periods }: {
  accounts: Option[]; history: HistoryRow[]; total: number; today: string; periods: Record<"mensal" | "semanal", DateRange>;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [generating, setGenerating] = useState<GeneratorKind | null>(null);
  const [toDelete, setToDelete] = useState<HistoryRow | null>(null);
  const [deleting, startDelete] = useTransition();

  const confirmDelete = (r: HistoryRow) => startDelete(async () => {
    const res = await deleteReport(r.id);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Relatório excluído.");
    setToDelete(null);
  });

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-sm text-muted-foreground">{availableLabel(total)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="h-8 has-[>svg]:px-2.5" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
            <IconRefresh className={cn("mr-2 size-4", refreshing && "animate-spin")} />Atualizar
          </Button>
          <Button className="h-8 border-0 has-[>svg]:px-2.5" onClick={() => setGenerating("personalizado")}><IconPlus className="mr-2 size-4" />Novo Relatório</Button>
        </div>
      </div>

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {GENERATOR_CARDS.map((c) => (
          <button
            key={c.type} type="button" onClick={() => setGenerating(c.type)}
            className="flex w-full cursor-pointer flex-col gap-6 rounded-xl border bg-card py-6 text-left text-card-foreground outline-none transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="p-4">
              <div className="flex items-center gap-3">
                <div className={cn("flex size-10 items-center justify-center rounded-lg", c.background)}><c.icon className={cn("size-5", c.color)} /></div>
                <div>
                  <p className="font-medium">{REPORT_TYPES[c.type].title}</p>
                  <p className="text-sm text-muted-foreground">{c.desc}</p>
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground">
        <div className="grid auto-rows-min items-start gap-2 px-6">
          <div className="leading-none font-semibold">Histórico de Relatórios</div>
          <div className="text-sm text-muted-foreground">{history.length ? `Mostrando 1 a ${history.length} de ${total}` : "Mostrando 0 de 0"}</div>
        </div>
        <div className="px-6">
          <div className="relative w-full overflow-x-auto">
            <table className="w-full table-auto caption-bottom text-sm">
              <thead className="[&_tr]:border-b">
                <tr className="border-b transition-colors hover:bg-muted/50">
                  <th className={cn(th, "w-[200px] sm:w-[300px]")}>Nome</th>
                  <th className={th}>Tipo</th>
                  <th className={th}>Status</th>
                  <th className={th}>Período</th>
                  <th className={th}>Formato</th>
                  <th className={th}>Criado em</th>
                  <th className={cn(th, "w-[50px]")}>Ações</th>
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {!history.length && (
                  <tr><td colSpan={7} className="h-24 text-center text-muted-foreground">Nenhum relatório gerado ainda</td></tr>
                )}
                {history.map((r) => (
                  <tr key={r.id} className="border-b transition-colors hover:bg-muted/50">
                    <td className="p-2 align-middle font-medium">{r.name}</td>
                    <td className="p-2 align-middle"><span className={cn(badgeBase, REPORT_TYPES[r.type].badge)}>{REPORT_TYPES[r.type].label}</span></td>
                    <td className="p-2 align-middle"><StatusBadge status={r.status} /></td>
                    <td className="p-2 align-middle"><span className="text-muted-foreground">{r.period}</span></td>
                    <td className="p-2 align-middle"><span className={cn(badgeBase, "border-transparent bg-destructive text-white")}>CSV</span></td>
                    <td className="p-2 align-middle"><span className="text-sm text-muted-foreground">{r.createdOn}</span></td>
                    <td className="p-2 align-middle">
                      <Menu.Root>
                        <Menu.Trigger render={<Button variant="ghost" size="icon" className="rounded-md aria-expanded:bg-transparent" aria-label="Ações do relatório" />}><IconDotsVertical className="size-4" /></Menu.Trigger>
                        <Menu.Portal>
                          <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
                            <Menu.Popup className="min-w-[8rem] origin-[var(--transform-origin)] rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
                              <Menu.Item className={menuItem} disabled={r.status !== "pronto"} onClick={() => router.push(`/relatorios/${r.id}`)}><IconEye className="mr-2 size-4 text-muted-foreground" />Visualizar</Menu.Item>
                              <Menu.Item className={menuItem} disabled={r.status !== "pronto"} render={<a href={`/relatorios/${r.id}/csv`} />}><IconDownload className="mr-2 size-4 text-muted-foreground" />Download</Menu.Item>
                              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
                              <Menu.Item className={cn(menuItem, "text-destructive")} onClick={() => setToDelete(r)}><IconTrash className="mr-2 size-4 text-muted-foreground" />Excluir</Menu.Item>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.Root>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {generating && <GenerateDialog key={generating} type={generating} accounts={accounts} today={today} period={generating === "personalizado" ? null : periods[generating]} onClose={() => setGenerating(null)} />}

      <AlertDialog.Root open={!!toDelete} onOpenChange={(o) => { if (!o && !deleting) setToDelete(null); }}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 [&>*]:min-w-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex flex-col gap-2 text-center sm:text-left">
              <AlertDialog.Title className="text-lg leading-none font-semibold">Excluir relatório?</AlertDialog.Title>
              <AlertDialog.Description className="text-sm text-muted-foreground">O relatório &quot;{toDelete?.name}&quot; será apagado do histórico. Isso não pode ser desfeito.</AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close disabled={deleting} render={<Button variant="outline" />}>Cancelar</AlertDialog.Close>
              <Button className="bg-destructive text-white hover:bg-destructive/90" disabled={deleting} onClick={() => toDelete && confirmDelete(toDelete)}>
                {deleting ? <><IconLoader2 className="mr-2 size-4 animate-spin" />Excluindo...</> : "Excluir"}
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}

function GenerateDialog({ type, accounts, today, period, onClose }: { type: GeneratorKind; accounts: Option[]; today: string; period: DateRange | null; onClose: () => void }) {
  const router = useRouter();
  const [sel, setSel] = useState(() => accounts.slice(0, MAX_REPORT_ACCOUNTS).map((c) => c.id));
  const [since, setSince] = useState(addDays(today, -29));
  const [until, setUntil] = useState(today);
  const [name, setName] = useState("");
  const [metrics, setMetrics] = useState<MetricId[]>(METRICS.map((m) => m.id));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const custom = type === "personalizado";

  const submit = () => start(async () => {
    setError(null);
    const r = await generateReport({ tipo: type, contas: sel, ...(custom ? { desde: since, ate: until, metricas: metrics, nome: name } : {}) });
    if (!r.ok) return void setError(r.error);
    onClose();
    router.push(r.url);
  });
  const toggleMetric = (id: MetricId) => setMetrics((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 grid max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
          <Dialog.Close aria-label="Fechar" disabled={pending} className="absolute top-4 right-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:outline-hidden disabled:pointer-events-none"><IconX className="size-4" /></Dialog.Close>
          <div className="flex flex-col gap-2 pr-6">
            <Dialog.Title className="text-lg leading-none font-semibold">{REPORT_TYPES[type].title}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">Gasto e resultados da Meta somados por moeda, com o que o AdsForge publicou no período.</Dialog.Description>
          </div>

          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Contas</span>
            {accounts.length ? (
              <MultiSelect label="Contas" emptyLabel="Escolher contas" options={accounts} value={sel} onChange={setSel} />
            ) : (
              <p className="text-muted-foreground">Nenhuma conta sincronizada. Sincronize em <Link href="/conexoes" className="text-primary hover:underline">Perfis Facebook</Link>.</p>
            )}
            {accounts.length > 0 && <span className="text-xs text-muted-foreground">Até {MAX_REPORT_ACCOUNTS} contas por relatório.</span>}
          </div>

          {period ? (
            <div className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">Período</span>
              <p className="text-muted-foreground">{periodLabel(period.desde, period.ate)}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-sm"><span className="font-medium">De</span><input type="date" className={inputClass} value={since} max={until || today} onChange={(e) => setSince(e.target.value)} /></label>
                <label className="flex flex-col gap-1.5 text-sm"><span className="font-medium">Até</span><input type="date" className={inputClass} value={until} min={since} max={today} onChange={(e) => setUntil(e.target.value)} /></label>
              </div>
              <p className="-mt-2 text-xs text-muted-foreground">No máximo {MAX_REPORT_DAYS} dias.</p>
              <label className="flex flex-col gap-1.5 text-sm"><span className="font-medium">Nome (opcional)</span><input className={inputClass} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label>
              <fieldset className="flex flex-col gap-1.5 text-sm">
                <legend className="mb-1.5 font-medium">Métricas</legend>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {METRICS.map((m) => (
                    <label key={m.id} className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={metrics.includes(m.id)} onChange={() => toggleMetric(m.id)} />{m.label}</label>
                  ))}
                </div>
              </fieldset>
            </>
          )}

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close disabled={pending} render={<Button variant="outline" />}>Cancelar</Dialog.Close>
            <Button disabled={pending || !accounts.length} onClick={submit}>
              {pending ? <><IconLoader2 className="mr-2 size-4 animate-spin" />Gerando...</> : "Gerar relatório"}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
