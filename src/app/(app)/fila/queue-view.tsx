"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { Tabs } from "@base-ui/react/tabs";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Film, Search, SquarePen, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Tip } from "@/components/tip";
import { IconAlertCircle, IconApps, IconArrowBackUp, IconBrowserCheck, IconBuildingStore, IconCheck, IconChevronDown, IconChevronRight, IconCircleDashed, IconClock, IconClockHour4, IconCopy, IconDownload, IconExternalLink, IconFileStack, IconFilter, IconFolder, IconFolders, IconHourglass, IconLayoutGrid, IconListDetails, IconLoader2, IconPhoto, IconPlayerPause, IconPlayerPlay, IconRefresh, IconSearch, IconSortDescending, IconTrash, IconUsers } from "@/components/icons/tabler";
import { IconFlame } from "@/components/icons/tabler-accounts";
import { IconNote } from "@/components/icons/tabler-dashboard-queue";
import { Select } from "@/components/app/select";
import { Button, buttonVariants } from "@/components/ui/button";
import { canTrash, ERROR_KIND_LABEL, JOB_LABEL, leftActive } from "@/lib/bulk/queue";
import { copyText } from "@/lib/copy";
import { toCsv } from "@/lib/csv";
import { BID_LABEL, friendlyError, exportRows, isTotalFailure, filterExportJobs, formatDuration, spTime, inTab, matchesWarmupFilter, norm, progressSegments, relativeTime, summaryRows, EXPORT_STATUSES, TABS, type ExportItem, type ExportFilter, type TabId, type summarizeItems } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { Tree } from "./tree";
import { backToDraft, cancelJob, jobItems, itemsForExport, moveToTrash, restoreJob, retryFailed, reuseConfig, saveNote } from "./actions";

// summary of the job config for the panel's Configuração tab; the page builds it from bulk_jobs.config
export type QueueCfg = {
  objective: string | null; budget: number | null; campaigns: number | null; adsetsPerCampaign: number | null;
  adsPerAdset: number | null; creativeLevel: string | null; campaignsPerCreative: number | null; creatives: number | null;
};
export type QueueJob = {
  id: string; name: string; status: string; total: number; done: number; failed: number; createdAt: string; stuck: boolean;
  accounts: string; accountIds: string[]; mine: boolean; deleted: boolean; existing: boolean; bid: string | null;
  connectionIds: string[]; connectionName: string | null; connectionKind: string | null;
  levels: ReturnType<typeof summarizeItems>["levels"]; kinds: string[]; durationMs: number | null;
  budgetMode?: string | null; cfg?: QueueCfg | null; publishedAt?: string | null; endedAt?: string | null; pages?: number;
  note?: string | null; // internal note (bulk_jobs.internal_note)
  isWarmupTest?: boolean; // test/warmup job (bulk_jobs.is_warmup_test)
  resumesAt?: string | null; // item rescheduled due to a Meta limit: time when the worker gets back to it
};
// fbId, startedAt, act (the account's act_…), page (the ad's page), media (the item's creative), attempts and the Meta error (code, subcode,
// userTitle, userMsg, raw) feed the tree and the details panel; without them those parts disappear
export type QueueItem = {
  id: string; level: string; name: string; status: string; error: string | null; errorKind: string | null; account: string; accountId: string; parentId: string | null;
  fbId?: string | null; startedAt?: string | null; act?: string | null; page?: { id: string; name: string; picture: string | null } | null;
  media?: { id: string; name: string; kind?: string } | null; attempts?: number;
  code?: number | null; subcode?: number | null; userTitle?: string | null; userMsg?: string | null; raw?: string | null;
};
type R = { ok: true } | { ok: false; error: string };
type Order = "volume" | "gravidade" | "recentes" | "az";

const PER_PAGE = 10;
const EMBEDDED_PER_PAGE = 3; // queue embedded in the Dashboard, as in the reference
const FIN = ["done", "partial", "failed"];
const ACTIVE = ["queued", "running", "publishing"];

// job card as in the reference: 20px pills, faint outline, 10px/500
const Chip = ({ children }: { children: React.ReactNode }) => <span className="inline-flex h-5 items-center gap-1 rounded-full border border-border/40 bg-muted/30 px-1.5 text-[10px] font-medium text-foreground">{children}</span>;
// as in the reference, finished or not: green complete, yellow partial, red none
const AccountCount = ({ done, total }: { done: number; total: number }) => <span className={total > 0 && done === total ? "text-success" : done > 0 && done < total ? "text-warning" : done === 0 && total > 0 ? "text-destructive" : undefined}>{done}/{total}</span>;
// per state: icon, icon color and soft badge background (the status is written in the badge; color is never the only cue); the running ones spin
const STATE: Record<string, [React.ComponentType<{ className?: string }>, string, string]> = {
  queued: [IconHourglass, "text-warning", "bg-warning-soft"], running: [IconLoader2, "text-info", "bg-info-soft"],
  publishing: [IconLoader2, "text-info", "bg-info-soft"], done: [IconCheck, "text-success", "bg-success-soft"],
  partial: [IconAlertCircle, "text-warning", "bg-warning-soft"], failed: [X, "text-destructive", "bg-destructive-soft"],
  canceled: [IconPlayerPause, "text-muted-foreground", "bg-muted"], draft: [IconCircleDashed, "text-subtle-foreground", "bg-muted"],
};
// error origin by class, as in the reference ("invalido" is the old key for Unknown); "Gravidade" puts the most severe first.
// Cascade has no origin and is left out of severity: the cause is the parent item's failure, which already has its own class
const ORIGIN: Record<string, string> = {
  checkpoint: "client_infra", app_dev: "client_infra", conta_desativada: "client_infra", pagina_permissao: "client_infra", pagamento: "client_infra",
  limite_conta: "client_infra", conexao: "client_infra", permissao: "client_infra", limite: "facebook", temporario: "facebook", politica: "facebook",
  infra: "adsforge", outro: "adsforge", invalido: "adsforge",
};
const WEIGHT: Record<string, number> = { adsforge: 3, facebook: 2, client_infra: 1 };
const severity = (j: QueueJob) => Math.max(0, ...j.kinds.map((k) => WEIGHT[ORIGIN[k]] ?? 0));

// reference labels; the state color stays in the icon
const STATS = [
  { key: "queued", label: "Anúncios na Fila", icon: IconClock, box: "text-warning" },
  { key: "running", label: "Anúncios Processando", icon: IconPlayerPlay, box: "text-info" },
  { key: "done", label: "Anúncios Criados", icon: IconCheck, box: "text-success" },
  { key: "failed", label: "Anúncios com Falha", icon: X, box: "text-destructive" },
] as const;

// reference filters; AdsForge has no catalog campaign, so "Catálogo + …" never matches
const KINDS: [string, string][] = [["catalogo-abo", "Catálogo + ABO"], ["catalogo-cbo", "Catálogo + CBO"], ["normal-abo", "Normal + ABO"], ["normal-cbo", "Normal + CBO"]];
const BIDS = Object.entries(BID_LABEL).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
// "Catalog Failed" 5th as in the reference; never matches (AdsForge has no catalog campaign), like "Catálogo + …" in Tipo
const CLASSES = Object.entries(ERROR_KIND_LABEL);
CLASSES.splice(4, 0, ["catalogo", "Catalog Failed"]);
const ORDERS: [Order, string, string][] = [["volume", "Volume (padrão)", "Volume"], ["gravidade", "Gravidade", "Gravidade"], ["recentes", "Mais recentes primeiro", "Mais recentes"], ["az", "Alfabética", "A→Z"]];
const CONFIRM = {
  lixeira: { title: "Mover para a lixeira?", text: "O registro será ocultado da lista mas continuará no histórico para auditoria. Você pode restaurar depois pela aba Lixeira. Campanhas/anúncios já criados no Facebook não serão afetados.", cancelLabel: "Cancelar", confirmLabel: "Remover" },
  repetir: { title: "Repetir os itens com falha?", text: "Os anúncios que já foram publicados não serão criados de novo. Só os itens com falha e os que ficaram pendentes voltam para a fila, e a publicação usa o orçamento configurado.", cancelLabel: "Voltar", confirmLabel: "Sim, repetir" },
  reutilizar: { title: "Reutilizar configuração?", text: "A configuração desta fila será carregada no wizard de criação de campanha. Você poderá revisar e alterar antes de criar.", cancelLabel: "Cancelar", confirmLabel: "Sim, reutilizar" },
  // without the reference's sentence about deferred video/image swaps: AdsForge does not have that feature
  cancelar: { title: "Cancelar processamento?", text: "Os itens já criados no Facebook serão mantidos, mas os itens pendentes não serão processados. Essa ação não pode ser desfeita.", cancelLabel: "Voltar", confirmLabel: "Sim, cancelar fila" },
} as const;
const PANEL_STATUS: Record<string, [string, string]> = {
  draft: ["Rascunho", "bg-muted text-muted-foreground"], publishing: ["Submetendo", "bg-info-soft text-info"], queued: ["Na fila", "bg-warning/10 text-warning"],
  running: ["Processando", "bg-primary/10 text-primary"], done: ["Concluída", "bg-success/10 text-success"], partial: ["Concluída", "bg-success/10 text-success"],
  // "Falha Total" also shows as Concluída in the reference panel ("Falhou" there is a failure of the whole job, which AdsForge does not have)
  failed: ["Concluída", "bg-success/10 text-success"], canceled: ["Cancelada", "bg-muted text-muted-foreground"],
};
const DOT: Record<string, string> = { done: "bg-success", failed: "bg-destructive", running: "bg-primary animate-pulse", pending: "bg-warning" };
const PANEL_TABS = [["resumo", "Resumo"], ["config", "Configuração"], ["itens", "Itens"], ["erros", "Erros"]] as const;
const ITEM_FILTERS = [["todos", "Todos"], ["falhas", "Só falhas"], ["sucesso", "Só sucesso"], ["cascata", "Cascata"]] as const;

// trigger = reference outline sm button; box = popover background, md shadow, enters and leaves in 150 ms
const trigger = "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-[8px] border border-border bg-background px-2.5 text-xs font-medium shadow-xs outline-none transition-[color,box-shadow] hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border-input dark:bg-input/30 dark:hover:bg-input/50";
// open menu: the reference (Radix, modal) blocks the pointer outside the menu and the trigger loses hover; clicking it closes via outside click
const menuOpen = "data-[popup-open]:pointer-events-none";
const box = "origin-[var(--transform-origin)] rounded-[8px] border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0";
const optionCls = "flex cursor-pointer select-none items-center gap-2 rounded-[6px] py-1.5 text-xs outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground";
const counter = "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-primary-foreground";
// card icon buttons: 32px ghost (40px on mobile)
const icon = "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-sm font-medium outline-none transition-[color,box-shadow] hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 sm:size-8 dark:hover:bg-accent/50";
const badge = "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-border bg-background px-2 py-0.5 text-xs font-normal text-foreground";
const emptyBox = "rounded-md border border-muted bg-muted/40 px-3 py-4 text-center text-sm text-muted-foreground";
const levelTag = "rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground";

const failuresText = (n: number) => `${n} ${n === 1 ? "falha" : "falhas"}`;
const MediaIcon = ({ kind }: { kind?: string }) => (kind === "video" ? <Film className="size-4 shrink-0 text-muted-foreground" /> : <IconPhoto className="size-4 shrink-0 text-muted-foreground" />);
const dateTime = (t: string | number) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" }).format(new Date(t));
function downloadCsv(items: ExportItem[], name: string) {
  download(toCsv(exportRows(items)), name);
}
function download(csv: string, name: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
// pagination numbers: up to 5 pages, all of them; otherwise 1, the neighbors of the current one and the last, with ellipses (0) between them
function pages(p: number, n: number): number[] {
  if (n <= 5) return Array.from({ length: n }, (_, i) => i + 1);
  const r = p > 3 ? [1, 0] : [1];
  for (let i = Math.max(2, p - 1); i <= Math.min(n - 1, p + 1); i++) r.push(i);
  return [...r, ...(p < n - 2 ? [0] : []), n];
}

// embedded: the same list at the end of the Dashboard (no counters, tabs, search, Tipo, Lance and Perfis; 3 per page; hidden with no jobs)
export function QueueView({ jobs, openId, items, canWrite, kpis, connections, now, embedded = false, initialShowWarmup = false }: {
  jobs: QueueJob[]; openId: string | null; items: QueueItem[]; canWrite: boolean; kpis: { queued: number; running: number; done: number; failed: number };
  connections: { id: string; name: string }[]; now: number; embedded?: boolean; initialShowWarmup?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("todos");
  const [q, setQ] = useState("");
  const [kinds, setKinds] = useState<string[]>([]);
  const [bids, setBids] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<string[]>([]);
  const [showTests, setShowTests] = useState(() => initialShowWarmup || (!!openId && jobs.some((j) => j.id === openId && j.isWarmupTest)));
  const [order, setOrder] = useState<Order>("recentes"); // reference default ("temporal")
  // open jobs: open and close instantly (without reloading the page), several at once, as in the reference
  const [openJobs, setOpenJobs] = useState<Set<string>>(() => new Set(openId ? [openId] : []));
  const [itemsOf, setItemsOf] = useState<Record<string, QueueItem[]>>(() => (openId ? { [openId]: items } : {}));
  // Next keeps this screen on leave; when coming back from "Criar Campanha" with ?job=, it opens the new job anyway
  const [seen, setSeen] = useState({ openId, items });
  if (seen.openId !== openId || seen.items !== items) {
    setSeen({ openId, items });
    if (openId) {
      if (seen.openId !== openId) {
        setOpenJobs((a) => new Set(a).add(openId));
        if (jobs.some((j) => j.id === openId && j.isWarmupTest)) setShowTests(true);
      }
      setItemsOf((m) => ({ ...m, [openId]: items }));
    }
  }
  // panel and confirmation keep the last job so the content does not vanish during the exit animation
  const [panel, setPanel] = useState({ id: "", open: false, tab: "resumo", filter: "todos" });
  const [confirm, setConfirm] = useState<{ kind: keyof typeof CONFIRM; id: string; open: boolean }>({ kind: "lixeira", id: "", open: false });
  // jobs this screen saw leave the queue/processing: re-read one last time (the stored snapshot is from before the end)
  const [before, setBefore] = useState({ jobs, saiu: [] as string[] });
  if (before.jobs !== jobs) setBefore({ jobs, saiu: leftActive(before.jobs, jobs) });
  // "N new" as in the reference: each displayed page adds the finished ones this tab had not shown yet (including on load);
  // the click resets the number without forgetting the seen ones; only Todos comes back without a badge (there it comes from the cache; the other tabs recount on each visit, measured)
  const [newCount, setNewCount] = useState({ vistos: new Set<string>() as ReadonlySet<string>, n: 0, calar: false });
  // 1 s clock for "Processando há" while a job is running (the server only sends the time on each refresh)
  const [tick, setTick] = useState<number | null>(null);
  const runningNow = jobs.some((j) => ["running", "publishing"].includes(j.status) && !j.deleted);
  useEffect(() => {
    if (!runningNow) return;
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [runningNow]);
  const clock = Math.max(now, tick ?? 0);
  const [running, setRunning] = useState<ReadonlySet<string>>(new Set());
  const [busy, start] = useTransition();

  const check = (key: string, on: boolean) => setRunning((s) => { const n = new Set(s); if (on) n.add(key); else n.delete(key); return n; });
  // fixed id: the auto refresh does not stack the same error
  const load = (id: string) => void jobItems(id).then((r) => { if (r.ok) setItemsOf((m) => ({ ...m, [id]: r.items })); else toast.error(r.error, { id: `itens-${id}` }); });
  // opening always re-reads (showing the stored one while it arrives): a card collapsed while the job was running kept a stale snapshot
  const toggle = (id: string) => {
    const openDialog = !openJobs.has(id);
    setOpenJobs((a) => { const n = new Set(a); if (openDialog) n.add(id); else n.delete(id); return n; });
    if (openDialog) load(id);
  };
  const openPanel = (id: string) => { setPanel({ id, open: true, tab: "resumo", filter: "todos" }); load(id); };
  // the page refreshes by itself while a job is running: the open tree and the panel follow along, and re-read when the job leaves the queue
  useEffect(() => {
    const ids = new Set(openJobs);
    if (panel.open) ids.add(panel.id);
    for (const id of ids) if (before.saiu.includes(id) || ACTIVE.includes(jobs.find((j) => j.id === id)?.status ?? "")) load(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when new data arrives from the server
  }, [jobs]);

  // "(N registros)" counts the tab after search, Tipo, Lance and Perfis: in the reference the error Class only filters the list (on the client)
  const warmupCount = useMemo(() => jobs.filter((j) => inTab(j.status, tab, j.deleted) && j.isWarmupTest).length, [jobs, tab]);
  const withoutClass = useMemo(() => {
    const terms = norm(q.trim()).split(/\s+/).filter(Boolean);
    return jobs.filter((j) => {
      const text = norm(`${j.name} ${j.note ?? ""} ${j.accounts} ${j.id} ${j.connectionName ?? ""} ${j.budgetMode ?? ""} ${j.bid ?? ""} ${j.bid ? BID_LABEL[j.bid] ?? "" : ""}`);
      return inTab(j.status, tab, j.deleted)
        && matchesWarmupFilter(j.isWarmupTest, showTests)
        && terms.every((t) => text.includes(t))
        && (!kinds.length || kinds.includes(`normal-${(j.budgetMode ?? "").toLowerCase()}`))
        && (!bids.length || bids.includes(j.bid ?? ""))
        && (!profiles.length || profiles.some((c) => j.connectionIds.includes(c)));
    });
  }, [jobs, tab, q, kinds, bids, profiles, showTests]);
  const shown = useMemo(() => {
    const l = withoutClass.filter((j) => !errors.length || errors.some((k) => j.kinds.includes(k)));
    // comes from the server newest to oldest; the sort is stable, so ties stay in that order
    if (order === "volume") return [...l].sort((a, b) => b.failed - a.failed);
    if (order === "gravidade") return [...l].sort((a, b) => severity(b) - severity(a));
    if (order === "az") return [...l].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    return l;
  }, [withoutClass, errors, order]);

  // 10 per page; changing tab, search, filter or order goes back to the 1st
  const filters = JSON.stringify([tab, q, kinds, bids, errors, profiles, showTests, order]);
  const [page, setPage] = useState({ filters, n: 1 });
  const perPage = embedded ? EMBEDDED_PER_PAGE : PER_PAGE;
  const totalPages = Math.max(1, Math.ceil(shown.length / perPage));
  const currentPage = Math.min(page.filters === filters ? page.n : 1, totalPages);
  // as in the reference, each page rebuilds the list: open cards close
  const goTo = (n: number) => { setOpenJobs(new Set()); setPage({ filters, n }); };
  const visible = shown.slice((currentPage - 1) * perPage, currentPage * perPage);
  const unseen = visible.filter((j) => FIN.includes(j.status) && !j.deleted && !newCount.vistos.has(j.id)).map((j) => j.id);
  if (unseen.length || newCount.calar) setNewCount({ vistos: new Set([...newCount.vistos, ...unseen]), n: newCount.calar ? newCount.n : newCount.n + unseen.length, calar: false });
  const activeItems = jobs.filter((j) => ACTIVE.includes(j.status) && !j.deleted).length;

  const [exportOpen, setExportOpen] = useState(false);
  const [note, setNote] = useState({ id: "", open: false });
  const exportQueue = async (j: QueueJob) => {
    check(`exportar:${j.id}`, true);
    const r = await itemsForExport([j.id]).catch(() => null);
    check(`exportar:${j.id}`, false);
    if (!r?.ok) return void toast.error("Falha ao exportar a fila");
    downloadCsv(r.items, `fila-${j.id.slice(0, 8)}.csv`);
    toast.success("CSV da fila gerado");
  };
  const action = async (key: string, run: () => Promise<R>, fail: string, ok: () => void) => {
    check(key, true);
    const r = await run().catch((): R => ({ ok: false, error: "Falha inesperada." }));
    check(key, false);
    if (r.ok) ok(); else toast.error(fail, { description: r.error });
    router.refresh();
  };
  const restore = (id: string) => void action(`restaurar:${id}`, () => restoreJob(id), "Erro ao restaurar", () => (jobs.find((j) => j.id === id)?.status === "draft"
    ? toast.success("Rascunho restaurado", { description: "Abra o rascunho para continuar editando e enviar a fila." })
    : toast.success("Registro restaurado")));
  const request = (kind: keyof typeof CONFIRM, id: string) => setConfirm({ kind, id, open: true });
  const runConfirm = () => {
    const { kind, id } = confirm;
    if (kind === "reutilizar") start(async () => {
      const r = await reuseConfig(id).catch(() => ({ ok: false as const, error: "Falha inesperada." }));
      if (r.ok) router.push(`/criar-campanha?rascunho=${r.id}`); else toast.error(r.error);
    });
    else if (kind === "repetir") void action(`repetir:${id}`, () => retryFailed(id), "Erro ao repetir", () => toast.success("Itens com falha serão repetidos"));
    else if (kind === "cancelar") void action(`cancelar:${id}`, () => cancelJob(id), "Erro ao cancelar", () => toast.success("Processamento cancelado"));
    else void action(`lixeira:${id}`, () => moveToTrash(id), "Erro ao mover para a lixeira", () => toast.success("Movido para a lixeira", { action: { label: "Desfazer", onClick: () => restore(id) } }));
  };

  const filtering = !!q.trim() || kinds.length + bids.length + errors.length + profiles.length > 0 || showTests;
  const clear = () => { setQ(""); setKinds([]); setBids([]); setErrors([]); setProfiles([]); setShowTests(false); };
  const panelJob = jobs.find((j) => j.id === panel.id);
  const c = CONFIRM[confirm.kind];

  // list card: header, filters and jobs separated by 24px
  const list = (
      <section className={cn("flex flex-col gap-3 md:gap-4", !embedded && "mt-6")}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2 text-base font-semibold">
            <IconHourglass className={cn("size-4", activeItems > 0 && !embedded ? "text-primary" : "text-muted-foreground")} />
            {embedded && "Fila de Processamento"}
            {activeItems > 0 && !embedded && <span className="ml-1 inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-transparent bg-primary px-1.5 py-0 text-[10px] font-medium text-primary-foreground">{activeItems} {activeItems > 1 ? "ativos" : "ativo"}</span>}
            {/* fixed English texts, as in the reference */}
            {newCount.n > 0 && (
              <button type="button" className="ml-1 cursor-pointer" title="Click to dismiss" aria-label={`${newCount.n} bulk${newCount.n === 1 ? "" : "s"} just completed`} onClick={() => setNewCount((s) => ({ ...s, n: 0 }))}>
                <span className="inline-flex animate-pulse items-center gap-1 rounded-full border border-success/50 bg-success/10 px-1.5 text-[10px] font-medium text-success"><IconCheck className="size-3" />{newCount.n} new</span>
              </button>
            )}
            {withoutClass.length > 0 && <span className="ml-2 text-xs font-normal text-muted-foreground">({withoutClass.length} {withoutClass.length === 1 ? "registro" : "registros"})</span>}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" className="h-8 gap-1 border-0 px-2.5 text-xs font-medium" title="Exportar itens com falha como CSV" aria-label="Exportar itens com falha como CSV" onClick={() => setExportOpen(true)}>
              <IconDownload className="size-4" /><span className="hidden sm:inline">Exportar CSV</span>
            </Button>
            <Button variant="ghost" className="size-8 border-0 p-0" aria-label="Atualizar fila" disabled={busy} onClick={() => start(() => router.refresh())}><IconRefresh className={cn("size-4", busy && "animate-spin")} /></Button>
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-2">
          {!embedded && <>
          <label className="relative w-full sm:w-[280px]">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: cat abo bid, nome, perfil, conta..."
              className="h-7 w-full rounded-[8px] border border-input bg-transparent py-1 pl-9 pr-3 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30" />
          </label>
          <FilterMenu label="Tipo" options={KINDS} selected={kinds} onChange={setKinds} />
          <FilterMenu label="Lance" options={BIDS} selected={bids} onChange={setBids} />
          </>}
          <FilterMenu label="Classe de erro" aria="Filtrar por classe de erro" icon={<IconFilter className="size-3.5" />} checkbox options={CLASSES} selected={errors} onChange={setErrors} />
          {errors.map((k) => (
            <button key={k} type="button" title="Clique para remover" onClick={() => setErrors(errors.filter((x) => x !== k))} className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-2 text-[11px] font-medium text-primary">
              {ERROR_KIND_LABEL[k] ?? k}<X className="size-3" />
            </button>
          ))}
          {!embedded && connections.length > 0 && <ProfileFilter profiles={connections} selected={profiles} onChange={setProfiles} />}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={showTests}
            onClick={() => setShowTests((v) => !v)}
            className={cn("h-7 gap-1.5 px-3 text-xs", showTests && "border-primary/40 bg-primary/10 text-primary")}
          >
            <span className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded border", showTests ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>
              {showTests && <Check className="size-2.5" />}
            </span>
            Mostrar testes/aquecimentos
            {warmupCount > 0 && <span className="rounded-full bg-muted px-1.5 text-[10px] font-medium text-muted-foreground">{warmupCount}</span>}
          </Button>
          {filtering && <Button variant="ghost" size="sm" className="h-7 gap-1.5 border-0 px-2.5 text-xs text-muted-foreground hover:text-foreground" onClick={clear}><X className="size-3.5" />Limpar filtros</Button>}
          <div className="ml-auto">
            <Menu.Root>
              <Menu.Trigger aria-label="Ordenar fila" className={cn(trigger, menuOpen, "gap-1")}><IconSortDescending className="size-3.5" />{ORDERS.find((o) => o[0] === order)?.[2]}</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
                  <Menu.Popup className={cn(box, "w-40")}>
                    <Menu.RadioGroup value={order} onValueChange={(v) => setOrder(v as Order)}>
                      {ORDERS.map(([v, l]) => (
                        <Menu.RadioItem key={v} value={v} closeOnClick className={cn(optionCls, "px-2")}>
                          <span className={cn("inline-flex size-3.5 shrink-0 rounded-full", order === v ? "bg-primary" : "bg-transparent")} />{l}
                        </Menu.RadioItem>
                      ))}
                    </Menu.RadioGroup>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </div>
        </div>

        <div>
          {!shown.length ? (
            <div className="py-8 text-center text-muted-foreground">
              <IconCircleDashed className="mx-auto mb-2 size-8 opacity-50" />
              <p className="text-sm">{tab === "lixeira" ? "A lixeira está vazia" : "Nenhum processamento em andamento"}</p>
              <p className="mt-1 text-xs">{tab === "lixeira" ? "Itens movidos para a lixeira ficam aqui para auditoria. Restaure quando precisar." : "Ao criar campanhas em lote, o progresso aparecerá aqui"}</p>
            </div>
          ) : (
            <div className="grid gap-3 3xl:grid-cols-2">
              {visible.map((j) => {
                const sec = progressSegments(j.done, j.failed, j.total);
                const w = canWrite && j.mine;
                const isOpen = openJobs.has(j.id);
                const L = j.levels;
                const finished = FIN.includes(j.status);
                const processed = j.durationMs !== null && finished;
                const queued = j.status === "queued";
                // since publishing: the draft may have been created days earlier (an old job without publishing_at uses the creation date)
                const since = formatDuration(clock - Date.parse(j.publishedAt ?? j.createdAt));
                // C/CJ/A mini badges: what was not created at each level of a finished job
                const failed = { C: finished ? L.campaign.total - L.campaign.done : 0, CJ: finished ? L.adset.total - L.adset.done : 0, A: finished ? L.ad.total - L.ad.done : 0 };
                // no ad created is "Falha Total" in the reference, even with campaigns created (the database stores "partial")
                const st = isTotalFailure(j.status, L.ad) ? "failed" : j.status;
                const [Icon, tone, background] = STATE[st] ?? STATE.canceled;
                const canceling = running.has(`cancelar:${j.id}`);
                return (
                  <article key={j.id} aria-labelledby={`job-name-${j.id}`} aria-describedby={`job-status-${j.id}`} className={cn("rounded-xl border bg-card p-4 transition-colors md:p-5", ACTIVE.includes(j.status) ? "border-primary/40" : "border-border")}>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Icon className={cn("size-4", tone, Icon === IconLoader2 && "animate-spin")} />
                      {/* queued: tip about why it is waiting (one submission per profile at a time), as in the reference */}
                      <Tip text={queued ? "Envios do mesmo perfil rodam um de cada vez para proteger sua conta no Facebook." : undefined}>
                        <span id={`job-status-${j.id}`} className={cn("inline-flex h-[22px] items-center rounded-full px-2 text-xs font-medium", background, tone, queued && "cursor-help")}>{JOB_LABEL[st] ?? st}</span>
                      </Tip>
                      {j.isWarmupTest && (
                        <span className="inline-flex h-5 items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-2 text-[10px] font-medium text-warning">
                          <IconFlame className="size-3" />Teste/Aquecimento
                        </span>
                      )}
                      {j.connectionName && (
                        <span className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
                          <span className="grid size-4 place-items-center rounded-full border border-primary/20 bg-primary/10 text-[8px] font-semibold uppercase leading-none text-primary">{j.connectionName.slice(0, 1)}</span>
                          {j.connectionName}
                        </span>
                      )}
                      {/* as in the reference: only the App chip (tip with the App used); profile and system user get no chip */}
                      {j.connectionKind === "app" && (
                        <Tip side="top" text={<><p className="text-xs font-semibold">Facebook App utilizado neste job:</p><div className="mt-1 flex items-center gap-1.5"><span className="inline-block size-1.5 shrink-0 rounded-full bg-success" /><span className="font-mono text-[10px]">{j.connectionName}</span></div></>}>
                          <span className="inline-flex h-5 cursor-help items-center gap-1 rounded-full border border-violet-800 bg-violet-500/10 px-1.5 text-[10px] font-medium text-violet-400">
                            <IconApps className="size-3" /><span className="hidden sm:inline">App</span>
                          </span>
                        </Tip>
                      )}
                      <div className="mt-3 flex flex-col gap-2 border-t border-border/30 pt-3 max-sm:order-last max-sm:w-full sm:mt-0 sm:ml-auto sm:w-auto sm:flex-row sm:items-center sm:gap-1 sm:border-t-0 sm:pt-0">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <button type="button" title="Copiar short ID" aria-label="Copiar short ID" onClick={() => void copyText(j.id.slice(0, 8), "Short ID copiado!", { duration: 1500 })} className="h-auto cursor-pointer px-2 py-1 font-mono transition-colors hover:text-foreground"># {j.id.slice(0, 8)}</button>
                          {j.status === "running" || j.status === "publishing" ? (
                            <span className="flex items-center gap-0.5"><IconClockHour4 className="size-3.5" />Processando há {since}</span>
                          ) : !queued && (
                            <span className="flex flex-wrap items-center gap-1">
                              <IconClockHour4 className="size-3.5" />
                              {processed && <span className="font-medium">Processado em {formatDuration(j.durationMs!)}</span>}
                              <span className={processed ? "whitespace-nowrap text-[10px] text-muted-foreground/60" : "font-medium"}>{processed ? "· " : ""}{relativeTime(j.publishedAt ?? j.createdAt, now)}</span>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {w && !j.deleted && (
                            <Tip text={j.note ? "Editar nota interna" : "Adicionar nota interna"}>
                              <button type="button" aria-label={j.note ? "Editar nota interna" : "Adicionar nota interna"} onClick={() => setNote({ id: j.id, open: true })} className={cn(icon, "text-muted-foreground hover:text-foreground")}><IconNote className="size-4" /></button>
                            </Tip>
                          )}
                          {w && j.stuck && <ActionButton run={backToDraft.bind(null, j.id)} confirmText="Apagar os itens deste lote e voltar a rascunho?">Voltar a rascunho</ActionButton>}
                          {j.status !== "draft" && (
                            <Tip text="Ver detalhes da fila">
                              <button type="button" aria-label="Ver detalhes da fila" onClick={() => openPanel(j.id)} className={cn(icon, "text-muted-foreground hover:text-primary")}><IconListDetails className="size-4" /></button>
                            </Tip>
                          )}
                          {/* same classes as the reference (outline + blue border); in dark mode the outline ones win, as there */}
                          {w && j.status === "draft" && !j.deleted && (
                            <Tip text="Continuar edição">
                              <Link href={`/criar-campanha?rascunho=${j.id}`} aria-label="Continuar edição" className={cn(buttonVariants({ variant: "outline", size: "icon" }), "size-10 border-primary/40 text-primary hover:bg-primary/10 hover:text-primary sm:size-8")}><SquarePen className="size-4" /></Link>
                            </Tip>
                          )}
                          {w && !j.deleted && j.status !== "draft" && (
                            <Tip text="Reutilizar configuração">
                              <button type="button" aria-label="Reutilizar configuração" disabled={busy} onClick={() => request("reutilizar", j.id)} className={cn(icon, "text-muted-foreground hover:text-primary")}><IconArrowBackUp className="size-4" /></button>
                            </Tip>
                          )}
                          {w && ["queued", "running"].includes(j.status) && (
                            <Tip text="Cancelar">
                              <button type="button" aria-label="Cancelar" disabled={canceling} onClick={() => request("cancelar", j.id)} className={cn(icon, "hover:text-accent-foreground")}>
                                {canceling ? <IconLoader2 className="size-4 animate-spin" /> : <IconPlayerPause className="size-4" />}
                              </button>
                            </Tip>
                          )}
                          {w && !j.deleted && j.failed > 0 && finished && (
                            <Tip text="Repetir itens com falha">
                              <button type="button" aria-label="Repetir itens com falha" disabled={running.has(`repetir:${j.id}`)} onClick={() => request("repetir", j.id)} className={cn(icon, "hover:text-accent-foreground")}>
                                {running.has(`repetir:${j.id}`) ? <IconLoader2 className="size-4 animate-spin" /> : <IconRefresh className="size-4" />}
                              </button>
                            </Tip>
                          )}
                          {w && !j.deleted && canTrash(j.status) && (
                            <button type="button" aria-label="Remover" disabled={running.has(`lixeira:${j.id}`)} onClick={() => request("lixeira", j.id)} className={cn(icon, "text-muted-foreground hover:text-destructive")}>
                              {running.has(`lixeira:${j.id}`) ? <IconLoader2 className="size-4 animate-spin" /> : <IconTrash className="size-4" />}
                            </button>
                          )}
                          {/* as in the reference: the text overflows the 32px box, centered */}
                          {w && j.deleted && (
                            <button type="button" aria-label="Restaurar" disabled={running.has(`restaurar:${j.id}`)} onClick={() => restore(j.id)} className={cn(icon, "text-success hover:text-success/70")}>
                              {running.has(`restaurar:${j.id}`) ? <IconLoader2 className="size-4 animate-spin" /> : <span className="text-xs font-medium">Restaurar</span>}
                            </button>
                          )}
                          {j.status !== "draft" && (
                            <button type="button" aria-label={isOpen ? "Recolher detalhes da fila" : "Expandir detalhes da fila"} aria-expanded={isOpen} onClick={() => toggle(j.id)} className={cn(icon, "hover:text-accent-foreground")}>
                              {isOpen ? <IconChevronDown className="size-4" /> : <IconChevronRight className="size-4" />}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* campaign name (the server stores it in the job when publishing), counts, pills and progress as in the reference */}
                    <ClampedName text={j.name} lines={4} id={`job-name-${j.id}`} className="text-sm font-semibold sm:text-base" />
                    {j.note && <p className="mt-1 text-xs text-muted-foreground italic break-words whitespace-pre-wrap">{j.note}</p>}
                    {j.status === "draft" && !j.deleted && (
                      <div className="mt-4 flex items-center gap-3 rounded-lg border border-border bg-muted px-4 py-3">
                        <IconCircleDashed className="size-5 shrink-0 text-subtle-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground">Rascunho</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">Configuração incompleta: finalize e envie para processamento</p>
                        </div>
                        {w && <Link href={`/criar-campanha?rascunho=${j.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 shrink-0 gap-1.5 border-primary/40 px-2.5 text-xs text-primary hover:bg-primary/10")}><SquarePen className="mr-1 size-3" />Continuar editando</Link>}
                      </div>
                    )}
                    {j.status !== "draft" && (
                      <>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground sm:gap-3 sm:text-xs">
                          <span className="whitespace-nowrap">{queued ? `${j.total} itens · aguardando` : `${j.done + j.failed}/${j.total} itens`}</span>
                          {j.done > 0 && <span className="flex items-center gap-0.5 whitespace-nowrap text-success"><IconCheck className="size-3.5" /> {j.done} sucesso</span>}
                          {j.failed > 0 && (
                            <span className="flex items-center gap-1.5 text-destructive">
                              <X className="size-3.5" /> {failuresText(j.failed)}
                              {failed.C + failed.CJ + failed.A > 0 && (
                                <span className="flex items-center gap-1 text-[10px] font-normal sm:text-[9px]">
                                  {failed.C > 0 && <span className="rounded bg-cyan-500/20 px-1 text-cyan-400">{failed.C}C</span>}
                                  {failed.CJ > 0 && <span className="rounded bg-orange-500/20 px-1 text-orange-400">{failed.CJ}CJ</span>}
                                  {failed.A > 0 && <span className="rounded bg-purple-500/20 px-1 text-purple-400">{failed.A}A</span>}
                                </span>
                              )}
                            </span>
                          )}
                          {queued && <span className="whitespace-nowrap text-warning">Na fila há {relativeTime(j.publishedAt ?? j.createdAt, now).replace(/^há /, "")}</span>}
                          {j.resumesAt && <span className="flex items-center gap-1 whitespace-nowrap text-warning"><IconClockHour4 className="size-3.5" />Aguardando liberação da Meta · retoma às {spTime(j.resumesAt)}</span>}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Chip><IconBuildingStore className="size-3 text-success" /><span className="text-foreground">{j.accountIds.length}</span><span> {j.accountIds.length === 1 ? "conta" : "contas"}</span></Chip>
                          {/* "pages" in fixed English, as in the reference */}
                          {(j.pages ?? 0) > 1 && <Chip><IconFileStack className="size-3 text-pink-600 dark:text-pink-400" /><span className="text-foreground">{j.pages}</span> pages</Chip>}
                          <Chip><IconFolder className="size-3 text-primary" /><AccountCount done={L.campaign.done} total={L.campaign.total} /> {L.campaign.total === 1 ? "campanha" : "campanhas"}</Chip>
                          <Chip><IconLayoutGrid className="size-3 text-orange-400" /><AccountCount done={L.adset.done} total={L.adset.total} /> {L.adset.total === 1 ? "conjunto" : "conjuntos"}</Chip>
                          <Chip><IconBrowserCheck className="size-3 text-purple-400" /><AccountCount done={L.ad.done} total={L.ad.total} /> {L.ad.total === 1 ? "anúncio" : "anúncios"}</Chip>
                        </div>
                        {/* when queued the reference does not show progress */}
                        {!queued && (
                          <div className="mt-4">
                            <div className="mb-1.5 flex items-center justify-between text-xs"><span className="text-[11px] text-muted-foreground">Progresso</span><span className="text-[13px] font-semibold">{sec.pct}%</span></div>
                            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-primary/20" role="progressbar" aria-valuenow={sec.pct} aria-valuemin={0} aria-valuemax={100}>
                              {/* processed/total in a single segment, with no red (as in the reference): green when finished, blue gradient while processing */}
                              <div className={cn("h-full transition-all", finished ? "bg-success" : j.status === "running" ? "bg-info" : "bg-primary")} style={{ width: `${sec.pct}%` }} />
                            </div>
                          </div>
                        )}
                      </>
                    )}
                    {L.campaign.done > 0 && (
                      <Link href={`/campanhas?contas=${j.accountIds.join(",")}`} className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-[8px] bg-primary px-3 py-2 text-sm font-medium text-primary-foreground outline-none transition-[color,box-shadow] hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-auto">
                        <IconExternalLink className="size-4" />Ver campanhas criadas
                      </Link>
                    )}
                    {isOpen && (itemsOf[j.id] ? <Tree items={itemsOf[j.id]} /> : <p className="mt-4 border-t border-dashed border-border pt-4 text-xs text-muted-foreground">Carregando detalhes...</p>)}
                  </article>
                );
              })}
              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                  <p className="text-xs text-muted-foreground">Página {currentPage} de {totalPages}</p>
                  <div className="flex flex-wrap items-center justify-center gap-1">
                    <Button variant="outline" size="sm" aria-label="Página anterior" disabled={currentPage === 1} onClick={() => goTo(currentPage - 1)} className="h-10 px-2.5 sm:h-8"><ChevronLeft className="size-4" /></Button>
                    <div className="flex items-center gap-1">
                      {pages(currentPage, totalPages).map((p, i) => (p === 0 ? <span key={`r${i}`} className="px-2 text-muted-foreground">...</span> : (
                        <Button key={p} variant={p === currentPage ? "default" : "outline"} size="sm" aria-current={p === currentPage ? "page" : undefined} onClick={() => goTo(p)} className={cn("size-10 p-0 text-sm sm:size-8", p === currentPage && "pointer-events-none")}>{p}</Button>
                      )))}
                    </div>
                    <Button variant="outline" size="sm" aria-label="Próxima página" disabled={currentPage === totalPages} onClick={() => goTo(currentPage + 1)} className="h-10 px-2.5 sm:h-8"><ChevronRight className="size-4" /></Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
  );
  // as in the reference, the Dashboard block disappears when there are no jobs (with the error Class filter, the empty state with "Limpar filtros" stays)
  if (embedded && !withoutClass.length) return null;

  return (
    <div>
      {embedded ? list : (
      <>
      {/* counters: one block per state; the color is in the icon, the number in normal text */}
      <div data-numeros className="mb-4 grid grid-cols-2 gap-2 md:mb-6 md:gap-3 lg:grid-cols-4">
        {STATS.map((s) => (
          <div key={s.key} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 md:px-4 md:py-3">
            <s.icon className={`size-4 shrink-0 ${s.box}`} />
            <div className="min-w-0">
              <div className="text-lg leading-6 font-semibold tracking-tight md:text-xl">{kpis[s.key]}</div>
              <div className="truncate text-xs text-muted-foreground">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* reference tabs: ←/→ arrows switch tabs; an inactive one does not change on hover. As there, each tab builds its own list:
          open cards close and "N new" resets */}
      <Tabs.Root value={tab} onValueChange={(v) => { setTab(v as TabId); setOpenJobs(new Set()); setNewCount({ vistos: new Set(), n: 0, calar: v === "todos" }); }}>
        <Tabs.List activateOnFocus className="inline-flex max-w-full gap-1 overflow-x-auto rounded-[10px] bg-muted p-[3px] [scrollbar-width:none]">
          {TABS.map((t) => (
            <Tabs.Tab
              key={t.id} value={t.id}
              className={cn("flex h-8 shrink-0 cursor-pointer items-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:h-9", tab === t.id ? "bg-popover text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {t.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>

      {/* the list sits in the tab panel (focusable, like the reference's TabsContent) */}
      <Tabs.Panel value={tab} className="outline-none">{list}</Tabs.Panel>
      </Tabs.Root>
      </>
      )}

      {/* "Detalhes da fila" side panel (720px, slides in from the right in 300 ms) */}
      <Dialog.Root open={panel.open} onOpenChange={(o) => { if (!o) setPanel((p) => ({ ...p, open: false })); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup finalFocus={false} className="fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-full flex-col overflow-x-hidden border-l bg-background shadow-lg outline-none transition-transform duration-300 ease-in-out data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full sm:max-w-[720px]">
            <Dialog.Title className="sr-only">Detalhes da fila</Dialog.Title>
            <Dialog.Description className="sr-only">Dossiê completo da fila: resumo, configuração, itens e erros.</Dialog.Description>
            {panelJob && (
              <Panel
                job={panelJob} items={itemsOf[panelJob.id]} tab={panel.tab} filter={panel.filter}
                onTab={(nextTab) => setPanel((p) => ({ ...p, tab: nextTab }))} onFilter={(filter) => setPanel((p) => ({ ...p, filter }))}
                exporting={running.has(`exportar:${panelJob.id}`)} onExport={() => void exportQueue(panelJob)}
                onReuse={canWrite && panelJob.mine && !panelJob.deleted ? () => { setPanel((p) => ({ ...p, open: false })); request("reutilizar", panelJob.id); } : undefined}
              />
            )}
            <Dialog.Close className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"><X className="size-4" /><span className="sr-only">Fechar</span></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <ExportQueues jobs={jobs} open={exportOpen} onOpenChange={setExportOpen} />
      <InternalNote job={jobs.find((j) => j.id === note.id)} open={note.open} onOpenChange={(o) => setNote((n) => ({ ...n, open: o }))} />

      <AlertDialog.Root open={confirm.open} onOpenChange={(o) => { if (!o) setConfirm((s) => ({ ...s, open: false })); }}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 max-h-[90vh] gap-4 overflow-y-auto overflow-x-hidden rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 [&>*]:min-w-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex flex-col gap-2 text-center sm:text-left">
              <AlertDialog.Title className="text-lg leading-none font-semibold">{c.title}</AlertDialog.Title>
              <AlertDialog.Description className="text-sm text-muted-foreground">{c.text}</AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close render={<Button variant="outline" />}>{c.cancelLabel}</AlertDialog.Close>
              <AlertDialog.Close render={<Button className={cn(confirm.kind === "cancelar" && "bg-destructive hover:bg-destructive/90")} />} onClick={runConfirm}>{c.confirmLabel}</AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}

const EXPORT_FILTER: ExportFilter = { from: "", to: "", dateField: "criacao", profile: "", account: "", name: "", id: "", status: [], result: "todos", trash: false };
const field = "h-9 w-full min-w-0 rounded-[8px] border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";
const fieldLabel = "flex items-center gap-1.5 text-sm font-medium leading-none";
const SEP = { semi: ";", virgula: ",", tab: "\t" } as const;

// the reference's "Exportar filas" dialog; the filters apply to this screen's jobs (up to 200, the same as the list)
function ExportQueues({ jobs, open, onOpenChange }: { jobs: QueueJob[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [f, setF] = useState(EXPORT_FILTER);
  const [mode, setMode] = useState<"A" | "B">("A");
  const [sep, setSep] = useState<keyof typeof SEP>("semi");
  const [generating, setGenerating] = useState(false);
  const change = (p: Partial<ExportFilter>) => setF((x) => ({ ...x, ...p }));
  const generate = async () => {
    setGenerating(true);
    try {
      const exportJobs = filterExportJobs(jobs, f);
      let rows: (string | number)[][] = summaryRows(exportJobs);
      if (mode === "A") {
        const ids = exportJobs.filter((j) => j.status !== "draft").map((j) => j.id);
        const r = ids.length ? await itemsForExport(ids) : { ok: true as const, items: [] };
        if (!r.ok) throw new Error(r.error);
        rows = exportRows(r.items);
      }
      download(toCsv(rows, SEP[sep]), `filas-${new Date().toISOString().slice(0, 10)}.csv`);
      toast.success("CSV gerado");
      onOpenChange(false);
    } catch {
      toast.error("Falha ao gerar o CSV");
    } finally {
      setGenerating(false);
    }
  };
  const text = (l: string, k: "profile" | "account" | "name" | "id", ph: string, mono?: boolean) => (
    <label className="grid gap-1.5"><span className={fieldLabel}>{l}</span><input value={f[k]} onChange={(e) => change({ [k]: e.target.value })} placeholder={ph} className={cn(field, mono && "font-mono")} /></label>
  );
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 grid max-h-[90vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-xl border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:max-w-[560px] sm:gap-4 sm:p-6">
          <div className="flex flex-col gap-2 text-center sm:text-left">
            <Dialog.Title className="flex items-center gap-2 text-lg font-semibold leading-none"><IconDownload className="size-4" />Exportar filas</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">Gera um CSV completo das filas com filtros aplicados no servidor. Modo detalhado inclui 1 linha por item (campanha, conjunto, anúncio) com horário de subida e mídia.</Dialog.Description>
          </div>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { change({ result: "com_falhas" }); setMode("A"); }}>Falhas no período</Button>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setF(EXPORT_FILTER); setMode("A"); }}>Tudo (detalhado)</Button>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setF({ ...EXPORT_FILTER, status: ["PAUSED_RATE_LIMIT"] }); setMode("B"); }}>Filas em cooldown</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5"><span className={fieldLabel}>Modo</span>
                <Select value={mode} onChange={(e) => setMode(e.target.value as "A" | "B")} className={field}><option value="A">Detalhado por item (A)</option><option value="B">Resumo por fila (B)</option></Select>
              </label>
              <label className="grid gap-1.5"><span className={fieldLabel}>Delimitador</span>
                <Select value={sep} onChange={(e) => setSep(e.target.value as keyof typeof SEP)} className={field}><option value="semi">Ponto e vírgula (Excel BR)</option><option value="virgula">Vírgula</option><option value="tab">Tabulação</option></Select>
              </label>
            </div>
            <div className="grid gap-1.5">
              <span className={fieldLabel}>Período</span>
              <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <input type="date" aria-label="De" title="De" value={f.from} onChange={(e) => change({ from: e.target.value })} className={field} />
                <input type="date" aria-label="Até" title="Até" value={f.to} onChange={(e) => change({ to: e.target.value })} className={field} />
                <Select aria-label="Data do período" value={f.dateField} onChange={(e) => change({ dateField: e.target.value as ExportFilter["dateField"] })} className={cn(field, "w-[130px]")}><option value="criacao">Criação</option><option value="inicio">Início</option><option value="conclusao">Conclusão</option></Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {text("Perfil Facebook", "profile", "Nome do perfil")}
              {text("Conta de anúncio", "account", "Nome ou ID da conta")}
              {text("Nomenclatura", "name", "Busca parcial no nome")}
              {text("ID da fila", "id", "Exato ou prefixo", true)}
            </div>
            <div className="grid gap-1.5">
              <span className={fieldLabel}><IconFilter className="size-3" />Status</span>
              <div className="flex flex-wrap gap-1">
                {EXPORT_STATUSES.map((s) => {
                  const on = f.status.includes(s);
                  return <Button key={s} type="button" size="sm" variant={on ? "secondary" : "outline"} aria-pressed={on} className="h-6 px-2 text-[11px]" onClick={() => change({ status: on ? f.status.filter((x) => x !== s) : [...f.status, s] })}>{s}</Button>;
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">Nenhum selecionado = todos os status.</p>
            </div>
            <label className="grid gap-1.5"><span className={fieldLabel}>Resultado</span>
              <Select value={f.result} onChange={(e) => change({ result: e.target.value as ExportFilter["result"] })} className={field}>
                <option value="todos">Todos</option><option value="com_falhas">Com falhas</option><option value="sem_falhas">Sem falhas</option><option value="sucesso_total">Sucesso total</option><option value="falha_total">Falha total</option>
              </Select>
            </label>
            <button type="button" role="checkbox" aria-checked={f.trash} onClick={() => change({ trash: !f.trash })} className="flex w-fit cursor-pointer items-center gap-2 text-sm">
              <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[6px] border shadow-xs", f.trash ? "border-primary bg-primary text-primary-foreground" : "border-input dark:bg-input/30")}>{f.trash && <Check className="size-3.5" />}</span>Incluir lixeira
            </button>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close render={<Button type="button" variant="ghost" />}>Cancelar</Dialog.Close>
            <Button type="button" disabled={generating} onClick={() => void generate()}>
              {generating ? <><IconLoader2 className="size-4 animate-spin" />Gerando...</> : <><IconDownload className="size-4" />Gerar CSV</>}
            </Button>
          </div>
          <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// the reference's "Editar nota interna" dialog (title always "Editar"); clearing the text removes the note
function InternalNote({ job, open, onOpenChange }: { job: QueueJob | undefined; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  // on open, the field gets the current note
  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) setText(job?.note ?? "");
  }
  const save = async () => {
    if (!job) return;
    setSaving(true);
    const r = await saveNote(job.id, text.trim() || null).catch((): R => ({ ok: false, error: "" }));
    setSaving(false);
    if (!r.ok) return void toast.error(r.error || "Não foi possível salvar a nota interna");
    toast.success("Nota interna salva");
    onOpenChange(false);
    router.refresh();
  };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 grid max-h-[90vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-xl border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:max-w-[480px] sm:gap-4 sm:p-6">
          <div className="flex flex-col gap-2 text-center sm:text-left">
            <Dialog.Title className="flex items-center gap-2 text-lg font-semibold leading-none"><IconNote className="size-5" />Editar nota interna</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">Um rótulo seu para reconhecer esta fila sem depender do nome técnico.</Dialog.Description>
          </div>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <span className="block text-sm font-medium">Fila</span>
              <p className="break-words font-mono text-xs text-muted-foreground">{job?.name}</p>
            </div>
            <div className="space-y-2">
              <label htmlFor="bulk-internal-note" className="block text-sm font-medium">Nota interna</label>
              <textarea
                id="bulk-internal-note" value={text} onChange={(e) => setText(e.target.value)} placeholder="Digite aqui" maxLength={280} rows={3} disabled={saving}
                className="flex field-sizing-content min-h-16 w-full min-w-0 resize-none whitespace-pre-wrap break-words rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none [overflow-wrap:anywhere] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30"
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Aparece no card e na busca da fila.</p>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{text.length}/280</span>
              </div>
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close disabled={saving} render={<Button type="button" variant="outline" className="h-9 px-4" />}>Cancelar</Dialog.Close>
            <Button type="button" disabled={saving} className="h-9 px-4" onClick={() => void save()}>
              {saving && <IconLoader2 className="mr-2 size-4 animate-spin" />}Salvar
            </Button>
          </div>
          <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// job name cut at N lines, with "Ver mais"/"Ver menos" only when it exceeds the limit (as in the reference)
function ClampedName({ text, lines, id, className }: { text: string; lines: number; id?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [whole, setWhole] = useState(false);
  const [clamped, setClamped] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(() => setClamped(el.scrollHeight > el.clientHeight + 1));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return (
    <span className="block min-w-0">
      <span ref={ref} id={id} className={cn("block break-words [overflow-wrap:anywhere]", className)} style={whole ? undefined : { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: lines, overflow: "hidden" }}>{text}</span>
      {(clamped || whole) && (
        <button type="button" aria-expanded={whole} onClick={() => setWhole(!whole)} className="mt-0.5 block cursor-pointer text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{whole ? "Ver menos" : "Ver mais"}</button>
      )}
    </span>
  );
}

// Tipo, Lance and error Class: 224px menu aligned left, ticks several without closing; counter on the trigger.
// `checkbox`: own little box before the text, icon before the label and no arrow (error Class)
function FilterMenu({ label, aria, icon: menuIcon, checkbox, options, selected, onChange }: {
  label: string; aria?: string; icon?: React.ReactNode; checkbox?: boolean; options: [string, string][]; selected: string[]; onChange: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const n = selected.length;
  const toggleOption = (v: string) => onChange((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]));
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={aria} className={cn(trigger, menuOpen, checkbox ? "gap-1" : "gap-1.5")}>
        {menuIcon}{label}
        {n > 0 && <span className={cn(counter, checkbox && "ml-1")}>{n}</span>}
        {!checkbox && <IconChevronDown className="size-3.5 opacity-50" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="start" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className={cn(box, "w-56", checkbox && "max-h-80 overflow-y-auto")}>
            {options.map(([v, l]) => {
              const on = selected.includes(v);
              return (
                <Menu.CheckboxItem key={v} checked={on} onCheckedChange={() => toggleOption(v)} className={cn(optionCls, checkbox ? "px-2" : "relative pr-2 pl-8")}>
                  {checkbox ? (
                    <span className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>{on && <Check className="size-2.5" />}</span>
                  ) : (
                    <Menu.CheckboxItemIndicator className="pointer-events-none absolute left-2 flex size-3.5 items-center justify-center"><Check className="size-4 shrink-0" /></Menu.CheckboxItemIndicator>
                  )}
                  <span className="flex-1">{l}</span>
                </Menu.CheckboxItem>
              );
            })}
            {checkbox && n > 0 && <Menu.Item closeOnClick={false} onClick={() => onChange([])} className={cn(optionCls, "mt-1 border-t px-2 text-muted-foreground")}>Limpar tudo</Menu.Item>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

// "Todos os perfis": 320px box aligned right, with search and multi-select (as in the reference)
function ProfileFilter({ profiles, selected, onChange }: { profiles: { id: string; name: string }[]; selected: string[]; onChange: React.Dispatch<React.SetStateAction<string[]>> }) {
  const [search, setSearch] = useState("");
  const fieldRef = useRef<HTMLInputElement>(null);
  const t = norm(search.trim());
  const list = [...profiles].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).filter((p) => norm(p.name).includes(t));
  const n = selected.length;
  return (
    <Popover.Root onOpenChange={(o) => { if (!o) setSearch(""); }}>
      <Popover.Trigger role="combobox" aria-label="Filtrar filas por perfil do Facebook" className={cn(trigger, "gap-1.5 font-normal")}>
        <IconUsers className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="whitespace-nowrap text-left">{n ? `${n} ${n === 1 ? "perfil" : "perfis"}` : "Todos os perfis"}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={fieldRef} className={cn(box, "w-[min(20rem,calc(100vw-2rem))] p-0")}>
            <div className="flex h-9 items-center gap-2 border-b px-3">
              <Search className="size-4 shrink-0 opacity-50" />
              <input ref={fieldRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar perfil" aria-label="Buscar perfil" className="flex h-10 w-full rounded-[8px] bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div className="max-h-72 overflow-y-auto py-1">
              {!list.length ? <div className="py-6 text-center text-sm text-muted-foreground">Nenhum perfil encontrado</div> : list.map((p) => {
                const on = selected.includes(p.id);
                return (
                  <button key={p.id} type="button" role="checkbox" aria-checked={on} onClick={() => onChange((m) => (m.includes(p.id) ? m.filter((x) => x !== p.id) : [...m, p.id]))} className="flex w-full cursor-pointer select-none items-center gap-2 px-3 py-2 text-left outline-none hover:bg-accent/50 focus-visible:bg-accent/50">
                    <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[6px] border shadow-xs", on ? "border-primary bg-primary text-primary-foreground" : "border-input dark:bg-input/30")}>{on && <Check className="size-3.5" />}</span>
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px]">{p.name.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase() || "?"}</span>
                    <span className="min-w-0 flex-1 break-words text-sm">{p.name}</span>
                  </button>
                );
              })}
            </div>
            {n > 0 && <div className="flex items-center justify-end border-t px-3 py-2"><Button variant="ghost" size="sm" onClick={() => onChange([])} className="h-6 border-0 px-2 text-[11px] text-muted-foreground hover:text-foreground">Limpar</Button></div>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// content of the "Detalhes da fila" panel: top with progress and badges, Resumo/Configuração/Itens/Erros tabs and footer
function Panel({ job, items, tab, filter, onTab, onFilter, exporting, onExport, onReuse }: {
  job: QueueJob; items: QueueItem[] | undefined; tab: string; filter: string; onTab: (v: string) => void; onFilter: (v: string) => void;
  exporting: boolean; onExport: () => void; onReuse?: () => void;
}) {
  const proc = job.done + job.failed;
  const pct = job.total ? Math.min(100, Math.round((proc / job.total) * 100)) : 0;
  const remaining = Math.max(0, job.total - proc);
  const finished = FIN.includes(job.status);
  const [label, tone] = PANEL_STATUS[job.status] ?? [job.status, "bg-muted text-muted-foreground"];
  const list = items ? [...items].reverse() : []; // newest first, as in the reference
  const byId = new Map(list.map((i) => [i.id, i]));
  const cascade = (i: QueueItem) => i.status === "failed" && (i.errorKind === "cascata" || byId.get(i.parentId ?? "")?.status === "failed");
  const failedItems = list.filter((i) => i.status === "failed");
  const filtered = filter === "falhas" ? failedItems : filter === "sucesso" ? list.filter((i) => i.status === "done") : filter === "cascata" ? list.filter(cascade) : list;
  // started_at is renewed on every write: the smallest marks the start and the largest, the end
  const starts = list.map((i) => Date.parse(i.startedAt ?? "")).filter((t) => !Number.isNaN(t));
  const dates = ([["Criada em", Date.parse(job.createdAt)], ["Iniciada em", starts.length ? Math.min(...starts) : NaN], ["Concluída em", finished && starts.length ? Math.max(...starts) : NaN]] as const).filter(([, t]) => !Number.isNaN(t));
  const accounts = [...new Map(list.map((i) => [i.accountId, i])).values()];
  // ads grouped by media, in creation order: basis for "Por mídia" and the "Criativos" block
  const groups = new Map<string, { m: NonNullable<QueueItem["media"]>; ads: QueueItem[] }>();
  for (const i of items ?? []) if (i.level === "ad" && i.media) { const g = groups.get(i.media.id) ?? { m: i.media, ads: [] }; g.ads.push(i); groups.set(i.media.id, g); }
  const medias = [...groups.values()];
  // the App used becomes a badge after the buying type, as in the reference
  const app = job.connectionKind === "app";
  const badges = [app ? null : job.connectionName, job.budgetMode, app ? job.connectionName : null, job.accountIds.length > 1 ? `${job.accountIds.length} contas` : null].filter((s): s is string => !!s);
  const levels = [["campaign", "Campanhas", IconFolders], ["adset", "Conjuntos", IconLayoutGrid], ["ad", "Anúncios", IconPhoto]] as const;
  const cfg = job.cfg;
  const blocks: [string, [string, string | number | null][]][] = cfg ? [
    ["Compra", [["Tipo de compra", job.budgetMode ?? null], ["Objetivo", cfg.objective], ["Orçamento", cfg.budget]]],
    ["Estrutura", [["Campanhas", cfg.campaigns], ["Conjuntos por campanha", cfg.adsetsPerCampaign], ["Anúncios por conjunto", cfg.adsPerAdset], ["Nível de criativo", cfg.creativeLevel], ["Campanhas por criativo", cfg.campaignsPerCreative], ["Criativos selecionados", cfg.creatives]]],
    ["Infraestrutura", [["Perfil", job.connectionName], ["App Facebook", job.connectionKind === "app" ? job.connectionName : null]]],
  ] : [];
  const downloadErrors = () => {
    downloadCsv(failedItems.map((i) => ({ job: job.name, level: i.level, name: i.name, account: i.account, status: i.status, error: i.error, errorKind: i.errorKind })), `fila-${job.id.slice(0, 8)}-itens-com-falha.csv`);
    toast.success("CSV dos itens com falha gerado");
  };
  const skeleton = <div className="space-y-3">{["h-5 w-2/5", "h-20 w-full", "h-5 w-1/3", "h-28 w-full"].map((s) => <div key={s} className={cn("animate-pulse rounded-md bg-accent", s)} />)}</div>;

  return (
    <>
      <div className="shrink-0 space-y-3 border-b bg-background px-5 pb-4 pt-5">
        <div className="flex items-start justify-between gap-3 pr-8">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold leading-snug"><ClampedName text={job.name} lines={3} className="text-base font-semibold leading-snug" /></h2>
            <button type="button" title="Copiar ID da fila" onClick={() => void copyText(job.id, "ID da fila copiado")} className="flex cursor-pointer items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">
              <span className="break-all text-left">{job.id}</span><IconCopy className="size-3 shrink-0" />
            </button>
          </div>
          <span className={cn("inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-transparent px-2 py-0.5 text-xs font-medium", tone)}>{label}</span>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{proc} de {job.total} itens processados</span>
            <span className="flex items-center gap-3">
              <span className="text-success">{job.done} sucesso</span>
              {job.failed > 0 && <span className="text-destructive">{failuresText(job.failed)}</span>}
              {remaining > 0 && <span>{remaining} restantes</span>}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-primary/20" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
        </div>
        {(badges.length > 0 || job.deleted || job.isWarmupTest) && (
          <div className="flex flex-wrap gap-1.5">
            {job.isWarmupTest && <span className={cn(badge, "border-warning/30 bg-warning/10 text-warning")}>Teste/Aquecimento</span>}
            {badges.map((s) => <span key={s} className={badge}>{s}</span>)}
            {job.deleted && <span className={cn(badge, "text-destructive")}>Na lixeira</span>}
          </div>
        )}
      </div>

      <Tabs.Root value={tab} onValueChange={(v) => onTab(String(v))} className="flex min-h-0 flex-1 flex-col gap-2">
        <Tabs.List activateOnFocus className="mx-5 mt-3 grid h-9 w-auto shrink-0 grid-cols-4 items-center rounded-[10px] bg-muted p-[3px] text-muted-foreground">
          {PANEL_TABS.map(([v, l]) => (
            <Tabs.Tab
              key={v} value={v} disabled={v === "erros" && !failedItems.length}
              className={cn("inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] border border-transparent px-2 py-1 text-sm font-medium outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-[disabled]:pointer-events-none data-[disabled]:opacity-50", tab === v ? "border-input bg-input/30 text-foreground shadow-sm" : "text-muted-foreground")}
            >
              {l}{v === "erros" && failedItems.length > 0 && <span className="ml-1.5 rounded-full bg-destructive/10 px-1.5 text-[10px] text-destructive">{failedItems.length}</span>}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-3">
          <Tabs.Panel value="resumo" className="space-y-5 outline-none">
            {/* as in the reference, Resumo and Configuração wait for the dossier (items) with the skeleton */}
            {!items ? skeleton : <>
            {job.failed > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm">
                <IconAlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-medium text-destructive">{failuresText(job.failed)} nesta fila</p>
                  <p className="text-xs text-muted-foreground">Alguns itens não foram criados. Os contadores abaixo podem não destacar onde ocorreram as falhas.</p>
                </div>
                {failedItems.length > 0 && <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 border-destructive/40 px-2.5 text-xs text-destructive hover:text-destructive" onClick={() => onTab("erros")}>Ver erros</Button>}
              </div>
            )}
            <section>
              <h3 className="mb-2 text-sm font-medium">Linha do tempo</h3>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-md border p-3 text-sm sm:grid-cols-2">
                {dates.map(([l, t]) => <div key={l} className="flex items-center justify-between gap-2"><dt className="text-muted-foreground">{l}</dt><dd className="font-mono text-xs">{dateTime(t)}</dd></div>)}
              </dl>
            </section>
            {job.levels.campaign.total + job.levels.adset.total + job.levels.ad.total > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Planejado vs subido</h3>
                <div className="grid grid-cols-3 gap-2">
                  {levels.map(([k, l, Icon]) => {
                    const { done, total } = job.levels[k];
                    const f = failedItems.filter((i) => i.level === k).length;
                    return (
                      <div key={k} className={cn("rounded-md border p-3 text-center", f > 0 && "border-destructive/30 bg-destructive/5")}>
                        <Icon className={cn("mx-auto mb-1 size-4", f > 0 ? "text-destructive" : "text-muted-foreground")} />
                        <p className="text-sm font-semibold"><span className={cn(f > 0 && "text-destructive")}>{f > 0 ? Math.max(0, Math.min(done, total - f)) : done}</span><span className="text-xs font-normal text-muted-foreground"> / {total}</span></p>
                        <p className="text-xs text-muted-foreground">{l}</p>
                        {f > 0 && <p className="mt-0.5 text-[11px] font-medium text-destructive">{failuresText(f)}</p>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            {medias.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Por mídia</h3>
                <div className="overflow-hidden rounded-md border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                        <th className="px-3 py-2 font-medium">Mídia</th><th className="px-3 py-2 text-right font-medium">Anúncios criados</th>
                        <th className="px-3 py-2 text-right font-medium">Campanhas</th><th className="px-3 py-2 text-right font-medium">Conjuntos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {medias.map(({ m, ads }) => {
                        const n = (...s: string[]) => ads.filter((a) => s.includes(a.status)).length;
                        const adSets = new Set(ads.map((a) => a.parentId));
                        const campaigns = new Set([...adSets].flatMap((c) => byId.get(c ?? "")?.parentId ?? []));
                        // reference texts: "falha" always singular; canceled counts as skipped
                        const extra = ([["falha", n("failed"), "text-destructive"], ["pendente", n("pending", "running"), undefined], ["pulados", n("canceled"), undefined]] as const).filter(([, q]) => q > 0);
                        return (
                          <tr key={m.id} className="border-b last:border-b-0">
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2"><MediaIcon kind={m.kind} /><span className="break-words">{m.name}</span></div>
                              {extra.length > 0 && <p className="mt-0.5 pl-6 text-[11px] text-muted-foreground">{extra.map(([l, q, cl], k) => <span key={l}>{k > 0 && " · "}<span className={cl}>{q} {l}</span></span>)}</p>}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-xs">{n("done")}<span className="text-muted-foreground"> / {ads.length}</span></td>
                            <td className="px-3 py-2 text-right font-mono text-xs">{campaigns.size}</td>
                            <td className="px-3 py-2 text-right font-mono text-xs">{adSets.size}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {accounts.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Contas envolvidas</h3>
                <ul className="space-y-1 rounded-md border p-3 text-sm">
                  {accounts.map((i) => <li key={i.accountId} className="flex items-center justify-between gap-2"><span className="break-words">{i.account}</span><span className="shrink-0 font-mono text-xs text-muted-foreground">{i.act ?? ""}</span></li>)}
                </ul>
              </section>
            )}
            </>}
          </Tabs.Panel>

          <Tabs.Panel value="config" className="space-y-5 outline-none">
            {!items ? skeleton : !cfg ? <p className={emptyBox}>Configuração indisponível para esta fila.</p> : blocks.map(([title, lines]) => (
              <section key={title}>
                <h3 className="mb-2 text-sm font-medium">{title}</h3>
                <dl className="space-y-1.5 rounded-md border p-3 text-sm">
                  {lines.map(([l, v]) => <div key={l} className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{l}</dt><dd className="break-words text-right">{v ?? "-"}</dd></div>)}
                </dl>
              </section>
            ))}
            {cfg && medias.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Criativos</h3>
                <ul className="space-y-1 rounded-md border p-3 text-sm">
                  {medias.map(({ m }) => <li key={m.id} className="flex items-center gap-2"><MediaIcon kind={m.kind} /><span className="break-words">{m.name}</span></li>)}
                </ul>
              </section>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="itens" className="space-y-3 outline-none">
            {!items ? skeleton : !list.length ? <p className={emptyBox}>Ainda não há itens para esta fila.</p> : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {ITEM_FILTERS.map(([v, l]) => <Button key={v} type="button" size="sm" variant={filter === v ? "default" : "ghost"} className={cn("h-7 border-0 px-2.5 text-xs", filter === v && "bg-destructive text-white hover:bg-destructive/80")} onClick={() => onFilter(v)}>{l}</Button>)}
                  <span className="ml-auto self-center text-xs text-muted-foreground">{filtered.length} itens</span>
                </div>
                {!filtered.length ? <p className={emptyBox}>Nenhum item para este filtro.</p> : (
                  <ul className="space-y-1.5">
                    {filtered.map((i) => (
                      <li key={i.id} className="rounded-md border px-3 py-2 text-sm">
                        <div className="flex items-start gap-2">
                          <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[i.status] ?? "bg-muted-foreground")} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className={levelTag}>{i.level}</span>
                              <span className="break-words font-medium">{i.name}</span>
                              {cascade(i) && <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">cascata</span>}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                              <span>{i.account}</span>
                              {i.page && <span>{i.page.name}</span>}
                              {i.media && <span className="flex items-center gap-1"><IconPhoto className="size-3" />{i.media.name}</span>}
                              {i.startedAt && i.status === "done" && <span className="flex items-center gap-1"><IconClock className="size-3" />subido às {dateTime(i.startedAt)}</span>}
                            </div>
                          </div>
                          {i.fbId && (
                            <button type="button" title="Copiar ID do Facebook" onClick={() => void copyText(i.fbId!, "ID do Facebook copiado")} className="flex shrink-0 cursor-pointer items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">{i.fbId}<IconCopy className="size-3" /></button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="erros" className="space-y-3 outline-none">
            {!failedItems.length ? <p className={emptyBox}>Nenhum erro nesta fila.</p> : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{failuresText(failedItems.length)}</span>
                  <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={downloadErrors}><IconDownload className="mr-1.5 size-3.5" />Baixar CSV dos itens com falha</Button>
                </div>
                {failedItems.map((i) => {
                  // as in the reference: friendly line (when known) and then the raw message; without "Como corrigir", whose steps were not copied
                  const primary = friendlyError(i.code, i.subcode) ?? i.error ?? "Erro desconhecido";
                  const rawMessage = i.raw ?? i.error;
                  return (
                  <div key={i.id} className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
                    <div className="flex items-start gap-2">
                      <X className="mt-0.5 size-4 shrink-0 text-destructive" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><span className={levelTag}>{i.level}</span><span className="break-words font-medium">{primary}</span></div>
                        <p className="break-words text-xs text-muted-foreground">{i.name}</p>
                        {rawMessage && rawMessage !== primary && <p className="break-words text-xs">{rawMessage}</p>}
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                          {i.code != null && <span>Código FB {i.code}</span>}
                          {i.subcode != null && <span>Subcódigo {i.subcode}</span>}
                          {i.errorKind && ORIGIN[i.errorKind] && <span>Origem: {ORIGIN[i.errorKind]}</span>}
                          {cascade(i) && <span>Causado por falha do item pai</span>}
                          {i.startedAt && <span className="flex items-center gap-0.5"><IconClock className="size-3" />{dateTime(i.startedAt)}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </>
            )}
          </Tabs.Panel>
        </div>
      </Tabs.Root>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t bg-background px-5 py-3">
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-sm" disabled={exporting} onClick={onExport}>
          {exporting ? <IconLoader2 className="mr-1.5 size-4 animate-spin" /> : <IconDownload className="mr-1.5 size-4" />}Exportar esta fila
        </Button>
        {onReuse && <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 px-2.5 text-sm" onClick={onReuse}><IconRefresh className="mr-1.5 size-4" />Reusar configuração</Button>}
      </div>
    </>
  );
}
