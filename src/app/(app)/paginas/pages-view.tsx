"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { ArrowDown, ArrowUp, Check, Loader2, Pencil, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type ReactElement, type ReactNode } from "react";
import { toast } from "sonner";
import { syncAllAccounts } from "@/app/(app)/contas/actions";
import { Facebook } from "@/components/app/facebook-icon";
import { Select } from "@/components/app/select";
import { Tip } from "@/components/tip";
import {
  IconBan, IconCircleCheck, IconCopy, IconExternalLink, IconEye, IconFilter, IconInfoCircle,
  IconRefresh, IconSearch, IconStack2, IconTrash,
} from "@/components/icons/tabler";
import { UnavailableBadge } from "@/components/unavailable";
import { IconBrandPagekit, IconCloudDownload, IconHelpCircle, IconShieldLock } from "./icons";
import { Button } from "@/components/ui/button";
import type { PagePoolWithItems } from "@/lib/page-pools";
import { cn } from "@/lib/utils";
import {
  setPagesBlacklistAction, deletePages, updatePagePoolAction, createPagePoolAction, deletePagePoolAction, eligiblePages, syncSlots,
} from "./actions";
import { matchesEligible, matchesStatus, DEFAULT_COLUMNS, PAGE_COLUMNS, slotsSortValue, STATUS_OPTIONS, type PageColumnId, type Slots } from "./logic";
import { PagesTable, type TableColumn } from "./pages-table";

export type PageListRow = {
  id: string; fbId: string; name: string; picture: string | null; canAdvertise: boolean; ig: string | null; category: string | null;
  connectionId: string; connection: string; access: "BM" | "Perfil";
  blacklisted: boolean; blacklistedAt: string | null;
  slots: Slots | null;
};

const badgeClass = "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium";
// reference two-line tip: title 12/500 and explanation 12/400 right below
const twoLineTip = (title: string, text: string) => <><p className="font-medium">{title}</p><p className="mt-1 opacity-70">{text}</p></>;
const formatWhen = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function SelectBtn({ label, w, icon, value, onChange, children }: { label: string; w: string; icon: ReactNode; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className={`relative ${w}`}>
      <span className="pointer-events-none absolute left-3 top-1/2 z-[1] -translate-y-1/2 text-muted-foreground">{icon}</span>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-[8px] border border-input bg-input/30 pl-9 pr-3 text-[14px] outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">{children}</Select>
    </label>
  );
}

// row icon (Facebook / eye) that opens, above it, "Abrir em nova aba" and "Copiar URL" for the link
function LinkPop({ url, label, children }: { url: string; label: string; children: ReactElement }) {
  const item = "size-8 p-0";
  return (
    <Popover.Root>
      <Popover.Trigger render={<Button variant="ghost" aria-label={label} className="size-8 p-0 data-[popup-open]:bg-accent/50" />}>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" sideOffset={4} className="z-50">
          <Popover.Popup className="flex w-auto origin-[var(--transform-origin)] gap-0.5 rounded-[8px] border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <Tip delay={200} text="Abrir em nova aba">
              <Button variant="ghost" aria-label="Abrir em nova aba" className={item} onClick={() => window.open(url, "_blank", "noopener,noreferrer")}><IconExternalLink className="size-4" /></Button>
            </Tip>
            <Tip delay={200} text="Copiar URL">
              <Button
                variant="ghost" aria-label="Copiar URL" className={item}
                onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("URL copiada!"), () => toast.error("Não foi possível copiar a URL"))}
              ><IconCopy className="size-4" /></Button>
            </Tip>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// confirmation in the reference AlertDialog pattern (the same as the Queue's)
function ConfirmDialog({ open, onOpenChange, title, text, confirmLabel, danger, onConfirm }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; text: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void }) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[10px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
          <div className="flex flex-col gap-2 text-center sm:text-left">
            <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">{text}</AlertDialog.Description>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Close render={<Button variant="outline" />}>Cancelar</AlertDialog.Close>
            <AlertDialog.Close render={<Button className={cn(danger && "bg-destructive text-white hover:bg-destructive")} />} onClick={onConfirm}>{confirmLabel}</AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function PoolModal({
  open,
  onOpenChange,
  pool,
  rows,
  profiles,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  pool: PagePoolWithItems | null;
  rows: PageListRow[];
  profiles: { id: string; name: string }[];
  onSaved: () => void;
}) {
  const [name, setName] = useState(pool?.name ?? "");
  const [description, setDescription] = useState(pool?.description ?? "");
  // keeps only non-blacklisted pages in the submitted state; old blacklisted ones are listed separately
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    (pool?.items ?? []).filter((it) => !it.blacklisted).map((it) => it.pageId),
  );
  const [search, setSearch] = useState("");
  const [origin, setOrigin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const eligible = useMemo(() => rows.filter((r) => !r.blacklisted), [rows]);
  const blacklistedCount = rows.length - eligible.length;
  const legacyBlacklisted = useMemo(
    () => (pool?.items ?? []).filter((it) => it.blacklisted),
    [pool],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eligible.filter(
      (r) => (!origin || r.connectionId === origin) && (!q || `${r.name} ${r.fbId}`.toLowerCase().includes(q)),
    );
  }, [eligible, origin, search]);

  const toggle = (id: string) => {
    setSelectedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const move = (idx: number, delta: -1 | 1) => {
    setSelectedIds((cur) => {
      const next = [...cur];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return cur;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const payload = { name, description, pageIds: selectedIds };
    const res = pool ? await updatePagePoolAction(pool.id, payload) : await createPagePoolAction(payload);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(pool ? "Pool atualizado!" : "Pool criado!");
    onOpenChange(false);
    onSaved();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[min(720px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[14px] border border-border bg-background shadow-lg outline-none">
          <div className="flex items-start justify-between border-b border-border px-6 py-4">
            <div>
              <Dialog.Title className="text-lg font-semibold">
                {pool ? "Editar Pool de Páginas" : "Novo Pool de Páginas"}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-muted-foreground">
                Organize páginas ativas para distribuição determinística em rodízio na criação em massa.
              </Dialog.Description>
            </div>
            <Dialog.Close aria-label="Fechar" disabled={saving} className="rounded-xs opacity-70 hover:opacity-100">
              <X className="size-4" />
            </Dialog.Close>
          </div>

          <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="block text-xs font-medium">Nome do pool *</span>
                  <input
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Pool Oferta Principal"
                    className="h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="block text-xs font-medium">Descrição (opcional)</span>
                  <input
                    maxLength={400}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Observação operacional sobre este grupo"
                    className="h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </label>
              </div>

              {legacyBlacklisted.length > 0 && (
                <div className="rounded-[8px] border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                  {legacyBlacklisted.length} {legacyBlacklisted.length === 1 ? "página deste pool foi movida para a Blacklist" : "páginas deste pool foram movidas para a Blacklist"} ({legacyBlacklisted.map((i) => i.name).join(", ")}) e será removida do pool ao salvar.
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex flex-col rounded-[10px] border border-border bg-muted/20 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Páginas disponíveis ({eligible.length})</span>
                    {blacklistedCount > 0 && (
                      <span className="text-[11px] text-muted-foreground">{blacklistedCount} na blacklist ocultas</span>
                    )}
                  </div>
                  <div className="mb-2 flex gap-2">
                    <div className="relative flex-1">
                      <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Buscar página..."
                        aria-label="Buscar página para o pool"
                        className="h-8 w-full rounded-[8px] border border-input bg-background pl-8 pr-2.5 text-xs outline-none focus-visible:border-ring"
                      />
                    </div>
                    <Select
                      aria-label="Filtrar origem no pool"
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      className="h-8 w-[130px] rounded-[8px] border border-input bg-background px-2 text-xs outline-none"
                    >
                      <option value="">Todas origens</option>
                      {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </div>
                  <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
                    {filtered.map((r) => {
                      const on = selectedIds.includes(r.id);
                      return (
                        <li key={r.id}>
                          <button
                            type="button"
                            onClick={() => toggle(r.id)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-[8px] border px-2.5 py-1.5 text-left text-xs transition-colors",
                              on ? "border-primary/40 bg-primary/10" : "border-transparent hover:bg-accent/50",
                            )}
                          >
                            <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] border", on ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                              {on && <Check className="size-3" strokeWidth={3} />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{r.name}</span>
                              <span className="block truncate text-[10px] text-muted-foreground">
                                {r.connection} · {r.fbId}{!r.canAdvertise ? " · Sem permissão" : ""}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {!filtered.length && (
                      <li className="py-6 text-center text-xs text-muted-foreground">Nenhuma página elegível encontrada.</li>
                    )}
                  </ul>
                </div>

                <div className="flex flex-col rounded-[10px] border border-border bg-muted/20 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Ordem no rodízio ({selectedIds.length})</span>
                    {selectedIds.length > 0 && (
                      <button type="button" onClick={() => setSelectedIds([])} className="text-[11px] text-muted-foreground hover:text-foreground">
                        Limpar
                      </button>
                    )}
                  </div>
                  <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
                    {selectedIds.map((id, idx) => {
                      const r = byId.get(id);
                      if (!r) return null;
                      return (
                        <li key={id} className="flex items-center gap-2 rounded-[8px] border border-border bg-background px-2.5 py-1.5 text-xs">
                          <span className="w-5 shrink-0 text-center font-mono text-[11px] text-muted-foreground">#{idx + 1}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{r.name}</span>
                            <span className="block truncate text-[10px] text-muted-foreground">{r.connection}</span>
                          </span>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <Button type="button" variant="ghost" size="icon" aria-label={`Subir ${r.name}`} disabled={idx === 0} onClick={() => move(idx, -1)} className="size-6">
                              <ArrowUp className="size-3" />
                            </Button>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Descer ${r.name}`} disabled={idx === selectedIds.length - 1} onClick={() => move(idx, 1)} className="size-6">
                              <ArrowDown className="size-3" />
                            </Button>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${r.name} do pool`} onClick={() => toggle(id)} className="size-6 text-destructive hover:text-destructive">
                              <X className="size-3" />
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                    {!selectedIds.length && (
                      <li className="py-10 text-center text-xs text-muted-foreground">
                        Selecione páginas à esquerda para compor este pool.
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4">
              <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
                {pool ? "Salvar alterações" : "Criar Pool"}
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function PagesView({
  rows,
  profiles,
  accounts,
  pools,
  isOwner,
  canWrite,
}: {
  rows: PageListRow[];
  profiles: { id: string; name: string }[];
  accounts: { id: string; name: string }[];
  pools: PagePoolWithItems[];
  isOwner: boolean;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"paginas" | "pools">("paginas");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [origin, setOrigin] = useState("");
  // "Aptas na conta": Facebook ids of the pages the chosen account can use (read from Meta, cached per account on this screen)
  const [account, setAccount] = useState("");
  const [eligibleIds, setEligibleIds] = useState<Set<string> | null>(null);
  const eligibleCache = useRef(new Map<string, Set<string>>());
  const requestedAccount = useRef("");
  const [loadingEligible, startEligible] = useTransition();
  const [sel, setSel] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<"" | "buscar" | "apagar">("");
  const [syncing, start] = useTransition();
  const [syncingSlots, startSlots] = useTransition();
  const [deleting, startDelete] = useTransition();
  const [updatingBlacklist, startBlacklist] = useTransition();

  // state of the Page Pools tab
  const [poolSearch, setPoolSearch] = useState("");
  const [poolModal, setPoolModal] = useState<{ open: boolean; pool: PagePoolWithItems | null; key: number }>({ open: false, pool: null, key: 0 });
  const [poolToDelete, setPoolToDelete] = useState<PagePoolWithItems | null>(null);
  const [deletingPool, startDeletePool] = useTransition();

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) =>
      (!t || `${r.name} ${r.fbId}`.toLowerCase().includes(t)) &&
      matchesStatus(status, r.canAdvertise, r.blacklisted) &&
      (!origin || r.connectionId === origin) &&
      matchesEligible(eligibleIds, r.fbId));
  }, [rows, q, status, origin, eligibleIds]);

  const filteredPools = useMemo(() => {
    const t = poolSearch.trim().toLowerCase();
    if (!t) return pools;
    return pools.filter(
      (p) =>
        p.name.toLowerCase().includes(t) ||
        (p.description ?? "").toLowerCase().includes(t) ||
        p.items.some((it) => it.name.toLowerCase().includes(t) || it.fbPageId.includes(t)),
    );
  }, [pools, poolSearch]);

  const chooseAccount = (id: string) => {
    setAccount(id);
    requestedAccount.current = id;
    const c = id ? eligibleCache.current.get(id) : null;
    if (!id || c) return setEligibleIds(c ?? null);
    // while reading, the list and the counter stay as they were; a response for an account that was already switched is ignored
    startEligible(async () => {
      const r = await eligiblePages(id);
      if (requestedAccount.current !== id) return;
      if (r.ok) { const s = new Set(r.ids); eligibleCache.current.set(id, s); setEligibleIds(s); }
      else { toast.error(r.error); setAccount(""); requestedAccount.current = ""; setEligibleIds(null); }
    });
  };
  // "deste perfil": the one chosen in Origem; with no choice, every profile with pages
  const deleteTargets = origin ? [origin] : [...new Set(rows.map((r) => r.connectionId))];
  const deleteCount = rows.filter((r) => deleteTargets.includes(r.connectionId)).length;
  const blacklistCount = rows.filter((r) => r.blacklisted).length;

  const importPages = () => start(async () => {
    const id = toast.loading("Importando páginas...");
    const r = await syncAllAccounts();
    if (r.ok) toast.success(r.msg, { id, duration: 5000 });
    else toast.error(r.error, { id, duration: 10000 });
    router.refresh();
  });
  const syncPageSlots = () => startSlots(async () => {
    const id = toast.loading("Lendo os slots das páginas na Meta...");
    const r = await syncSlots();
    const msg = r.ok ? `${r.pages} ${r.pages === 1 ? "página atualizada" : "páginas atualizadas"}` : "";
    if (!r.ok) toast.error(r.error, { id, duration: 10000 });
    else if (r.warnings.length) toast.warning(msg, { id, duration: 10000, description: r.warnings.slice(0, 3).join(" · ") + (r.warnings.length > 3 ? ` · e mais ${r.warnings.length - 3}` : "") });
    else toast.success(msg, { id });
    router.refresh();
  });
  const deleteAll = () => startDelete(async () => {
    const id = toast.loading("Removendo páginas...");
    const r = await deletePages(deleteTargets);
    if (r.ok) { toast.success(`${r.deleted} páginas removidas`, { id }); setSel([]); }
    else toast.error(r.error, { id });
    router.refresh();
  });
  const updateBlacklist = (ids: string[], blacklisted: boolean) => startBlacklist(async () => {
    const id = toast.loading(blacklisted ? "Movendo para blacklist..." : "Removendo da blacklist...");
    const r = await setPagesBlacklistAction(ids, blacklisted);
    if (r.ok) {
      toast.success(
        blacklisted
          ? `${r.updated} ${r.updated === 1 ? "página adicionada" : "páginas adicionadas"} à blacklist`
          : `${r.updated} ${r.updated === 1 ? "página removida" : "páginas removidas"} da blacklist`,
        { id },
      );
      if (ids.length > 1) setSel([]);
      router.refresh();
    } else {
      toast.error(r.error, { id });
    }
  });
  const confirmDeletePool = () => {
    if (!poolToDelete) return;
    const target = poolToDelete;
    startDeletePool(async () => {
      const id = toast.loading("Excluindo pool...");
      const r = await deletePagePoolAction(target.id);
      if (r.ok) {
        toast.success(`Pool "${target.name}" excluído`, { id });
        setPoolToDelete(null);
        router.refresh();
      } else {
        toast.error(r.error, { id });
      }
    });
  };

  const fbUrl = (r: PageListRow) => `https://facebook.com/${r.fbId}`;
  const definitions: Record<PageColumnId, Omit<TableColumn<PageListRow>, "id" | "defaultVisible">> = {
    pagina: {
      header: "Página", sortValue: (r) => r.name, size: 320, min: 200, max: 450,
      cell: (r) => (
        <div className={cn("flex max-w-[320px] items-center gap-3", r.blacklisted && "opacity-75")}>
          {r.picture
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={r.picture} alt="" loading="lazy" className="size-8 shrink-0 rounded-full object-cover" />
            : <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary">{r.name.slice(0, 1).toUpperCase()}</span>}
          <div className="min-w-0">
            <div className="truncate text-sm font-medium" title={r.name}>{r.name}</div>
            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">ID: {r.fbId}</div>
          </div>
        </div>
      ),
    },
    slots: {
      header: "Slots Disponíveis", sortValue: (r) => slotsSortValue(r.slots), size: 170, min: 140, max: 220,
      extra: (
        <Tip className="max-w-[280px] text-center" text={twoLineTip("Limite de anúncios por página", "Anúncios ativos ou em análise que a Meta permite por página. No limite, anúncios novos não publicam.")}>
          <span aria-label="Sobre os slots" tabIndex={0} className="inline-flex cursor-help text-muted-foreground"><IconInfoCircle className="size-3.5" /></span>
        </Tip>
      ),
      cell: (r) => {
        const s = r.slots;
        if (!s) return <span className="text-xs text-muted-foreground">Não sincronizado</span>;
        const pct = s.limit === null ? 0 : s.limit === 0 ? 100 : Math.min(100, (s.used / s.limit) * 100);
        return (
          <Tip delay={300} text={`${s.used} em uso${s.limit === null ? ", sem limite informado pela Meta" : ` de ${s.limit}`} · lido em ${formatWhen(s.syncedAt)}`}>
            <div className="min-w-[120px] cursor-help">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium tabular-nums">{s.free ?? "—"}</span>
                <span className="text-muted-foreground tabular-nums">/ {s.limit ?? "—"}</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", pct >= 90 ? "bg-destructive" : pct >= 70 ? "bg-warning" : "bg-success")} style={{ width: `${pct}%` }} />
              </div>
            </div>
          </Tip>
        );
      },
    },
    status: {
      header: "Status", sortValue: (r) => (r.blacklisted ? 0 : r.canAdvertise ? 2 : 1), size: 220, min: 120, max: 320,
      cell: (r) => r.blacklisted
        ? (
          <Tip delay={300} className="max-w-[280px] text-center" text={twoLineTip("Página na Blacklist", "Ocultada ao criar campanhas e ignorada automaticamente nos pools.")}>
            <span className={`${badgeClass} cursor-help border-destructive/30 bg-destructive/10 text-destructive`}><IconBan className="size-3" />Blacklist</span>
          </Tip>
        )
        : r.canAdvertise
          ? (
            <Tip delay={300} className="max-w-[280px] text-center" text={twoLineTip("O status desta página nunca foi verificado", "O AdsForge ainda não confirmou a saúde desta página com o Facebook. Isso não impede anunciar com ela.")}>
              <span className={`${badgeClass} cursor-help border-muted-foreground/20 bg-muted/50 text-muted-foreground`}><IconHelpCircle className="size-3" />Não verificado</span>
            </Tip>
          )
          : <span className={`${badgeClass} border-warning/20 bg-warning/10 text-warning`}><IconShieldLock className="size-3" />Sem permissão de anunciante</span>,
    },
    categoria: { header: "Categoria", sortValue: (r) => r.category, size: 150, cell: (r) => <span className="text-sm text-muted-foreground">{r.category ?? "—"}</span> },
    acesso: {
      header: "Tipo de Acesso", sortValue: (r) => r.access, size: 100, min: 80, max: 120,
      cell: (r) => {
        const color = r.access === "Perfil" ? "border-purple-500/20 bg-purple-500/10 text-purple-500" : "border-blue-500/20 bg-blue-500/10 text-blue-500";
        const s = <span className={`${badgeClass} cursor-help ${color}`}><span className={`size-1.5 animate-pulse rounded-full ${r.access === "Perfil" ? "bg-purple-500" : "bg-blue-500"}`} />{r.access}</span>;
        // the tip text for the BM badge wasn't seen in the reference: no tip
        return r.access === "Perfil" ? <Tip delay={300} className="max-w-[280px] text-center" text={twoLineTip("Acesso via Perfil", "Acesso administrativo direto pelo seu perfil pessoal do Facebook")}>{s}</Tip> : s;
      },
    },
    conexao: {
      header: "Origem / Acesso", menu: "Nome do Perfil", sortValue: (r) => r.connection, size: 200, min: 150, max: 300,
      cell: (r) => (
        <Tip delay={300} text="Perfil do Facebook que tem acesso a esta página">
          <span className="flex cursor-help items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#1877F2]/10"><Facebook className="size-3.5 text-link" /></span>
            <span className="text-sm break-words" title={r.connection}>{r.connection}</span>
          </span>
        </Tip>
      ),
    },
    origem: {
      header: "Origem", size: 120, min: 100, max: 160,
      cell: () => (
        <Tip delay={300} text="Importada via Facebook API (pode ter limitações)">
          <span className={`${badgeClass} cursor-help border-blue-500/20 bg-blue-500/10 text-blue-500`}><IconCloudDownload className="size-3" />API</span>
        </Tip>
      ),
    },
    // optional in the reference ("IG @"), hidden by default
    ig: { header: "IG @", sortValue: (r) => r.ig, cell: (r) => <span className="text-sm text-muted-foreground">{r.ig ?? "—"}</span> },
  };
  const columns: TableColumn<PageListRow>[] = [
    ...PAGE_COLUMNS.map((id) => ({ id, ...definitions[id], ...(!DEFAULT_COLUMNS.includes(id) ? { defaultVisible: false } : {}) })),
    {
      id: "acoes", header: "", pinned: true, size: 170,
      cell: (r) => (
        // shows on row hover; stays visible with keyboard focus or with the popover open
        <div className="flex justify-end gap-1 pr-1 opacity-0 transition-opacity group-hover/linha:opacity-100 focus-within:opacity-100 has-[[data-popup-open]]:opacity-100">
          <LinkPop url={fbUrl(r)} label="Página no Facebook"><Facebook className="size-4 text-link" /></LinkPop>
          <LinkPop url={`https://business.facebook.com/latest/home?asset_id=${r.fbId}`} label="Página no Meta Business Suite"><IconEye className="size-4" /></LinkPop>
          {canWrite && (
            r.blacklisted ? (
              <Tip text="Remover da Blacklist">
                <Button
                  variant="ghost"
                  disabled={updatingBlacklist}
                  aria-label="Remover da Blacklist"
                  onClick={() => updateBlacklist([r.id], false)}
                  className="size-8 p-0 text-success hover:bg-success/10 hover:text-success"
                >
                  <IconCircleCheck className="size-4" />
                </Button>
              </Tip>
            ) : (
              <Tip text="Adicionar à Blacklist">
                <Button
                  variant="ghost"
                  disabled={updatingBlacklist}
                  aria-label="Adicionar à Blacklist"
                  onClick={() => updateBlacklist([r.id], true)}
                  className="size-8 p-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <IconBan className="size-4" />
                </Button>
              </Tip>
            )
          )}
        </div>
      ),
    },
  ];

  const chosen = rows.filter((r) => sel.includes(r.id));
  const toolbar = chosen.length > 0 && (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-2">
        <span role="status" className="text-xs font-medium text-primary">{chosen.length} selecionados</span>
        <Button variant="ghost" className="h-6 border-0 px-2 text-xs hover:bg-primary/20" onClick={() => setSel([])}>Limpar</Button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="outline" className="h-7 border-blue-500/20 bg-blue-500/5 px-2.5 text-xs text-blue-600 hover:bg-blue-500/10 hover:text-blue-600" onClick={() => chosen.forEach((r) => window.open(fbUrl(r), "_blank", "noopener,noreferrer"))}>
          <IconExternalLink className="mr-1 size-3" />Abrir no Facebook ({chosen.length})
        </Button>
        {canWrite && (
          <>
            <Button
              variant="outline"
              disabled={updatingBlacklist}
              onClick={() => updateBlacklist(chosen.map((r) => r.id), true)}
              className="h-7 border-destructive/20 bg-destructive/5 px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <IconBan className="mr-1 size-3" />Blacklist
            </Button>
            <Button
              variant="outline"
              disabled={updatingBlacklist}
              onClick={() => updateBlacklist(chosen.map((r) => r.id), false)}
              className="h-7 border-success/20 bg-success/5 px-2.5 text-xs text-success hover:bg-success/10 hover:text-success"
            >
              <IconCircleCheck className="mr-1 size-3" />Remover Blacklist
            </Button>
          </>
        )}
      </div>
    </div>
  );

  return (
    // screen height: the table body scrolls inside the card with the header and pagers in view (AdsForge radius-2xl is 14, the reference uses 16)
    <section className="flex h-[calc(100svh-112px)] min-h-[480px] flex-col overflow-x-hidden rounded-[16px] border border-border bg-card">
      <h1 className="sr-only">Páginas</h1>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-6 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Seções de páginas" className="inline-flex rounded-[10px] border border-border bg-background/60 p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "paginas"}
              onClick={() => setTab("paginas")}
              className={cn(
                "flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
                tab === "paginas" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <IconBrandPagekit className="size-3.5" />
              Páginas ({rows.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "pools"}
              onClick={() => setTab("pools")}
              className={cn(
                "flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
                tab === "pools" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <IconStack2 className="size-3.5" />
              Pools de Páginas ({pools.length})
            </button>
          </div>
          {tab === "paginas" ? (
            <p className="min-w-0 text-xs text-muted-foreground">
              {shown.length} de {rows.length} páginas{blacklistCount > 0 ? ` · ${blacklistCount} na blacklist` : ""}
            </p>
          ) : (
            <p className="min-w-0 text-xs text-muted-foreground">
              {filteredPools.length} de {pools.length} {pools.length === 1 ? "pool" : "pools"}
            </p>
          )}
        </div>

        {tab === "paginas" ? (
          <div className="flex flex-wrap items-center gap-2">
            {isOwner && (
              <Tip text="Re-importar páginas de todas as contas via API do Facebook">
                <Button variant="outline" className="h-9 gap-2 px-2.5" disabled={syncing} onClick={() => (rows.length ? setConfirming("buscar") : importPages())}>
                  {syncing ? <Loader2 className="size-4 animate-spin" /> : <IconCloudDownload className="size-4" />}Buscar via API
                </Button>
              </Tip>
            )}
            {isOwner && (
              <Tip text="Ler na Meta o limite de anúncios de cada página (todas as contas conectadas)">
                <Button variant="outline" className="h-9 gap-2 px-2.5" disabled={syncingSlots} onClick={syncPageSlots}>
                  {syncingSlots ? <Loader2 className="size-4 animate-spin" /> : <IconRefresh className="size-4" />}Sincronizar Slots
                </Button>
              </Tip>
            )}
            {isOwner && rows.length > 0 && (
              <Tip text="Remover todas as páginas deste perfil">
                <Button
                  variant="outline" disabled={deleting} onClick={() => setConfirming("apagar")}
                  className="h-9 gap-2 border-destructive/20 px-2.5 text-destructive hover:bg-destructive/10"
                ><IconTrash className="size-4" />Deletar Todas</Button>
              </Tip>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Button
                className="h-9 gap-1.5 px-3"
                onClick={() => setPoolModal((m) => ({ open: true, pool: null, key: m.key + 1 }))}
              >
                <Plus className="size-4" />
                Novo Pool
              </Button>
            )}
          </div>
        )}
      </div>

      {tab === "paginas" ? (
        <>
          <div className="border-b border-border bg-muted/20 px-6 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SelectBtn label="Status" w="w-[180px]" icon={<IconFilter className="size-4" />} value={status} onChange={setStatus}>
                <option value="">Todos os Status</option>
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value} disabled={o.unavailable}>
                    <span className="flex items-center gap-2"><span className={`size-2 shrink-0 rounded-full ${o.dot}`} />{o.label}{o.unavailable && <UnavailableBadge className="py-0 leading-4" />}</span>
                  </option>
                ))}
              </SelectBtn>
              <SelectBtn label="Origem" w="w-[200px]" icon={<Facebook className="size-4" />} value={origin} onChange={setOrigin}>
                <option value="">Todas as Origens</option>
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </SelectBtn>
              <SelectBtn label="Aptas na conta" w="w-[170px]" icon={loadingEligible ? <Loader2 className="size-3.5 animate-spin" /> : <IconCircleCheck className="size-3.5" />} value={account} onChange={chooseAccount}>
                <option value="">Aptas na conta</option>
                {accounts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SelectBtn>
              <label className="relative w-full sm:ml-auto sm:w-auto">
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar página..." aria-label="Buscar página"
                  className="h-9 w-full rounded-[8px] border border-input bg-input/30 py-1 pr-3 pl-9 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-[250px]"
                />
              </label>
            </div>
          </div>
          <PagesTable
            id="paginas" columns={columns} rows={shown} rowKey={(r) => r.id} selected={sel} onSelectedChange={setSel} toolbar={toolbar}
            empty={(
              <div className="flex flex-col items-center justify-center gap-3 text-muted-foreground">
                <IconBrandPagekit className="size-8 text-muted-foreground/50" />
                <div className="text-center">
                  <p className="text-sm font-medium">Nenhuma página encontrada</p>
                  <p className="text-xs">Tente ajustar os filtros ou criar um novo item</p>
                </div>
              </div>
            )}
          />
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/20 px-6 py-3">
            <p className="text-xs text-muted-foreground">
              Agrupe páginas ativas para alternar automaticamente em rodízio por anúncio ou por conjunto na criação de campanhas.
            </p>
            <label className="relative w-full sm:w-auto">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={poolSearch}
                onChange={(e) => setPoolSearch(e.target.value)}
                placeholder="Buscar pool..."
                aria-label="Buscar pool"
                className="h-9 w-full rounded-[8px] border border-input bg-input/30 py-1 pr-3 pl-9 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-[250px]"
              />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            {!filteredPools.length ? (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 text-center text-muted-foreground">
                <IconStack2 className="size-8 text-muted-foreground/50" />
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {pools.length ? "Nenhum pool encontrado para esta busca" : "Nenhum Pool de Páginas cadastrado"}
                  </p>
                  <p className="mt-1 text-xs">
                    {pools.length ? "Ajuste a busca acima." : "Crie um pool para organizar e distribuir páginas em rodízio nas campanhas em massa."}
                  </p>
                </div>
                {canWrite && !pools.length && (
                  <Button onClick={() => setPoolModal((m) => ({ open: true, pool: null, key: m.key + 1 }))}>
                    <Plus className="mr-1.5 size-4" />
                    Criar primeiro pool
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredPools.map((pool) => {
                  const active = pool.items.filter((it) => !it.blacklisted);
                  const blocked = pool.items.filter((it) => it.blacklisted);
                  return (
                    <article key={pool.id} className="flex flex-col justify-between gap-3 rounded-[12px] border border-border bg-background/60 p-4 shadow-xs">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="truncate text-sm font-semibold">{pool.name}</h2>
                            {pool.description && (
                              <p className="mt-0.5 text-xs text-muted-foreground">{pool.description}</p>
                            )}
                          </div>
                          {canWrite && (
                            <div className="flex shrink-0 items-center gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Editar ${pool.name}`}
                                onClick={() => setPoolModal((m) => ({ open: true, pool, key: m.key + 1 }))}
                                className="size-8"
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Excluir ${pool.name}`}
                                disabled={deletingPool}
                                onClick={() => setPoolToDelete(pool)}
                                className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                              >
                                <IconTrash className="size-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`${badgeClass} border-success/20 bg-success/10 text-success`}>
                            {active.length} {active.length === 1 ? "página ativa" : "páginas ativas"}
                          </span>
                          {blocked.length > 0 && (
                            <span className={`${badgeClass} border-destructive/30 bg-destructive/10 text-destructive`}>
                              {blocked.length} na blacklist (ignorada)
                            </span>
                          )}
                        </div>

                        {pool.items.length > 0 ? (
                          <ul className="flex flex-wrap gap-1.5 pt-1">
                            {pool.items.map((it, idx) => (
                              <li
                                key={it.pageId}
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1 text-xs",
                                  it.blacklisted
                                    ? "border-destructive/30 bg-destructive/5 text-destructive line-through opacity-75"
                                    : "border-border bg-card",
                                )}
                              >
                                <span className="font-mono text-[10px] text-muted-foreground">#{idx + 1}</span>
                                <Facebook className="size-3 shrink-0 text-link" />
                                <span className="max-w-[180px] truncate">{it.name}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-muted-foreground">Nenhuma página vinculada.</p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirming === "buscar"} onOpenChange={(o) => !o && setConfirming("")} confirmLabel="Buscar via API" onConfirm={importPages}
        title="Buscar páginas via API?" text="As páginas de todos os perfis serão importadas de novo pela API do Facebook."
      />
      <ConfirmDialog
        open={confirming === "apagar"} onOpenChange={(o) => !o && setConfirming("")} confirmLabel="Deletar Todas" danger onConfirm={deleteAll}
        title="Deletar todas as páginas?" text={`${deleteCount} ${deleteCount === 1 ? "página será removida" : "páginas serão removidas"} do AdsForge. Elas voltam no próximo Buscar via API se o perfil ainda tiver acesso.`}
      />
      <ConfirmDialog
        open={!!poolToDelete}
        onOpenChange={(o) => !o && setPoolToDelete(null)}
        confirmLabel="Excluir Pool"
        danger
        onConfirm={confirmDeletePool}
        title="Excluir Pool de Páginas?"
        text={poolToDelete ? `O pool "${poolToDelete.name}" será removido. As páginas continuarão disponíveis normalmente.` : ""}
      />
      <PoolModal
        key={poolModal.key}
        open={poolModal.open}
        onOpenChange={(o) => setPoolModal((m) => ({ ...m, open: o }))}
        pool={poolModal.pool}
        rows={rows}
        profiles={profiles}
        onSaved={() => router.refresh()}
      />
    </section>
  );
}
