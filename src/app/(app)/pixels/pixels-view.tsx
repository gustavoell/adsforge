"use client";
import { Menu } from "@base-ui/react/menu";
import { Radar, TriangleAlert, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Select } from "@/components/app/select";
import { Tip } from "@/components/tip";
import { IconCheck, IconChevronDown, IconChevronRight, IconHelpCircle, IconRefresh, IconSearch, IconUsers, IconX } from "@/components/icons/tabler";
import { IconShare } from "@/components/icons/tabler-pixels";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { popoverBox } from "../catalogo/column-filter";
import { timeAgo } from "../catalogo/logic";
import { UpdatedAgo } from "./updated-ago";
import { CatalogsTab, type ReadState } from "./catalogs-tab";
import { SharePixel, type ShareTarget, type ShareKind } from "./share-pixel";
import { Avatar, CopyIdChip, SearchPicker } from "./search-picker";
import { matchesAccountStatus, isInUse, filterAccounts, NO_BM, NO_INFO, PIXEL_STATE_LABEL, type TargetAccount, type PixelState, type AccountStatusFilter } from "./pixel-rules";

export type PixelRow = { key: string; id: string; name: string; account: string; accountId: string; bm: string | null; bmId?: string | null; active: boolean; profile?: string | null };
// read from Meta together with the state: owner BM and last event
export type PixelMeta = { owner: { id: string; name: string } | null; lastEvent: number | null };
type Bm = { id: string; name: string };
type Pixel = { id: string; name: string; bms: Bm[]; owner: Bm | null; accounts: { name: string; id: string; active: boolean; bm: string | null }[] };
type SortOrder = "problemas" | "recente" | "contas" | "nome";
const STATE_WEIGHT: Record<PixelState, number> = { indisponivel: 0, nunca: 1, parado: 2, recebendo: 3 }; // "Problemas primeiro"

const GRAY = "border-border/60 bg-muted text-muted-foreground";
export const STATE_BADGE: Record<PixelState, string> = { recebendo: "border-success/20 bg-success/8 text-success", parado: "border-warning/20 bg-warning/8 text-warning", nunca: GRAY, indisponivel: GRAY };
// reference columns, including the breaks below @4xl
const COLS = "grid-cols-[fit-content(50%)_minmax(0,1fr)] @xl:grid-cols-[fit-content(50%)_minmax(0,1fr)_10rem] @4xl:grid-cols-[minmax(0,1fr)_10rem_14rem_10rem] @4xl:gap-x-3 @5xl:grid-cols-[minmax(0,1fr)_10rem_15rem_10rem] @5xl:gap-x-4";
const COLS_C = "grid-cols-1 @xl:grid-cols-[auto_auto_minmax(0,1fr)_9rem] @4xl:grid-cols-[minmax(0,2.5fr)_minmax(0,1.5fr)_minmax(0,1.5fr)_9rem]";
const headerRow = "hidden gap-x-4 border-b px-3 pb-1.5 text-xs font-medium text-muted-foreground @4xl:grid";
const cellClass = "relative z-10 flex min-w-0 flex-wrap items-center gap-1.5 @4xl:min-h-8";
const rowClass = "relative grid items-start gap-x-4 gap-y-1 px-3 py-2";
const listClass = "flex flex-col divide-y text-sm";
const columnClass = "contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3";
const listItemClass = "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5";
export const BADGE_BASE = "inline-flex w-fit max-w-full shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-left text-xs font-medium whitespace-normal";
// reference joined toggle (Em uso/Todos, Ativas/Todas): no gap between the buttons and no shadow
const joinedToggle = "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 border border-input bg-transparent px-3 text-sm font-medium whitespace-nowrap outline-none transition-[color,box-shadow] first:rounded-l-md last:rounded-r-md not-first:border-l-0 hover:bg-accent hover:text-accent-foreground focus:z-10 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:bg-accent aria-checked:text-accent-foreground";
const emptyClass = "flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-muted-foreground";
const searchInput = "h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 py-1 pl-8 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const toggleButton = "h-9 min-w-9 cursor-default gap-2 bg-transparent px-2 hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:bg-transparent dark:hover:bg-accent";
const nameButton = "flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left text-sm font-medium break-words after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring/50";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// parts separated by "·" as in the reference
function DotSeparated({ children, className }: { children: ReactNode[]; className?: string }) {
  return (
    <span className={cn("flex min-w-0 flex-wrap items-center", className)}>
      {children.filter(Boolean).map((c, i) => (
        <span key={i} className={cn("relative inline-flex max-w-full min-w-0 items-center break-words", i > 0 && "pl-2.5")}>
          {i > 0 && <span aria-hidden className="absolute left-0 w-2.5 text-center">·</span>}{c}
        </span>
      ))}
    </span>
  );
}

export function StateBadge({ s }: { s: PixelState | undefined }) {
  return (
    <span className={cn(BADGE_BASE, s ? STATE_BADGE[s] : GRAY)}>
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", !s || STATE_BADGE[s] === GRAY ? "bg-muted-foreground/50" : "bg-current")} />
      {s ? PIXEL_STATE_LABEL[s] : NO_INFO}
    </span>
  );
}

export const NoPixelBadge = () => (
  <span className={cn(BADGE_BASE, STATE_BADGE.parado)}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />Sem pixel</span>
);

// a pixel can be in several accounts: the list groups by pixel and shows "onde está"
export function PixelsView({ rows, accounts, states, meta = {}, jobUsage = {}, isOwner, profiles, readAt, failed }: {
  rows: PixelRow[]; accounts: TargetAccount[]; states: Record<string, PixelState>; meta?: Record<string, PixelMeta>; jobUsage?: Record<string, { n: number; lastUsedAt: string }>;
  isOwner: boolean; profiles: Bm[]; readAt: string; failed?: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  // tab, search, open row and toggles in the URL as in the reference (?tab=accounts, ?q=, ?open=, ?withoutPixel=1, ?group=bm); without requesting the page from the server again
  const tab = sp.get("tab") === "accounts" ? "contas" : sp.get("tab") === "catalogs" ? "catalogos" : "pixels";
  const openId = sp.get("open");
  const withoutPixel = sp.get("withoutPixel") === "1";
  const grouped = sp.get("group") === "bm";
  const profileParam = sp.get("perfil");
  const profile = profileParam === "todos" ? "" : profileParam ?? (profiles.length === 1 ? profiles[0].id : "");
  const updateParams = (m: Record<string, string | null>, push = true) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v); else p.delete(k);
    window.history[push ? "pushState" : "replaceState"](null, "", p.size ? `?${p}` : window.location.pathname);
  };
  const [q, setQ] = useState(sp.get("q") ?? "");
  const setSearch = (v: string) => { setQ(v); updateParams({ q: v.trim() ? v : null }, false); };
  const [stateFilter, setStateFilter] = useState<"" | PixelState | "sem">("");
  const [accountStatus, setAccountStatus] = useState<AccountStatusFilter>("ativas");
  const [showNotice, setShowNotice] = useState(true);
  const [showReadInfo, setShowReadInfo] = useState(true);
  const [sortOrder, setSortOrder] = useState<SortOrder>("problemas");
  const [bm, setBm] = useState("");
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const now = Date.parse(readAt); // timestamp of the server read: pure render
  const [reloadKey, setReloadKey] = useState(0);
  const [cat, setCat] = useState<ReadState>(() => ({ loading: tab === "catalogos", at: null })); // the Catalogs tab's own read
  const loading = pending || (tab === "catalogos" && cat.loading);
  // on the Catalogs tab, Refresh re-reads only the catalogs (read from Meta by the tab itself)
  const reload = () => {
    if (tab !== "catalogos") return start(() => router.refresh());
    setCat((c) => ({ ...c, loading: true })); setReloadKey((r) => r + 1);
  };

  const profileRows = useMemo(() => (profile ? rows.filter((r) => r.profile === profile) : rows), [rows, profile]);
  const profileAccounts = useMemo(() => (profile ? accounts.filter((c) => c.profile === profile) : accounts), [accounts, profile]);
  const activeByAccount = useMemo(() => new Map(accounts.map((c) => [c.fb, c.active])), [accounts]);
  const allPixels = useMemo(() => {
    const m = new Map<string, Pixel>();
    const bmsByPixel = new Map<string, Map<string, string>>();
    for (const r of profileRows) {
      const p = m.get(r.id) ?? { id: r.id, name: r.name, bms: [], owner: meta[r.id]?.owner ?? null, accounts: [] };
      p.accounts.push({ name: r.account, id: r.accountId, active: activeByAccount.get(r.accountId) ?? r.active, bm: r.bm });
      const b = bmsByPixel.get(r.id) ?? new Map<string, string>();
      if (r.bm) b.set(r.bmId ?? r.bm, r.bm);
      bmsByPixel.set(r.id, b);
      m.set(r.id, p);
    }
    // pixel BM: the owner read from Meta; without it, the BMs of the accounts it is in
    return [...m.values()].map((p) => ({ ...p, bms: p.owner ? [p.owner] : [...bmsByPixel.get(p.id)!].map(([id, name]) => ({ id, name })) }));
  }, [profileRows, meta, activeByAccount]);
  const isPixelInUse = (p: Pixel) => isInUse(states[p.id], jobUsage[p.id]?.lastUsedAt, now);
  const [inUseFilter, setInUseFilter] = useState<"uso" | "todos">(() => (allPixels.some(isPixelInUse) ? "uso" : "todos"));

  const t = q.trim().toLowerCase();
  const tc = t.replace(/^act_/, "");
  const searched = allPixels.filter((p) => !t || p.name.toLowerCase().includes(t) || p.id.includes(t)
    || p.bms.some((b) => b.name.toLowerCase().includes(t) || b.id.includes(t)) || p.accounts.some((c) => c.name.toLowerCase().includes(t) || c.id.includes(tc)));
  const inUseCount = searched.filter(isPixelInUse).length;
  // the initial state only applies on mount: after "Ler de novo", Profile or another read with none in use, show All
  const effectiveInUse = inUseFilter === "uso" && !t && inUseCount === 0 ? "todos" : inUseFilter;
  const pixels = searched
    .filter((p) => (effectiveInUse === "todos" || isPixelInUse(p)) && (!stateFilter || (stateFilter === "sem" ? !states[p.id] : states[p.id] === stateFilter))
      && (!bm || (bm === NO_BM ? !p.bms.length : p.bms.some((b) => b.id === bm))))
    .sort((a, b) => (sortOrder === "nome" ? 0
      : sortOrder === "contas" ? b.accounts.length - a.accounts.length
        : sortOrder === "recente" ? (meta[b.id]?.lastEvent ?? 0) - (meta[a.id]?.lastEvent ?? 0)
          : STATE_WEIGHT[states[a.id] ?? "nunca"] - STATE_WEIGHT[states[b.id] ?? "nunca"]) || a.name.localeCompare(b.name));

  // pixels of each account (id without act_)
  const pixelsByAccount = useMemo(() => {
    const m = new Map<string, { id: string; name: string }[]>();
    for (const r of profileRows) m.set(r.accountId, [...(m.get(r.accountId) ?? []), { id: r.id, name: r.name }]);
    return m;
  }, [profileRows]);
  const accountBms = useMemo(() => {
    const m = new Map<string, [string, number]>();
    for (const c of profileAccounts) if (c.bmId) m.set(c.bmId, [c.bmName ?? c.bmId, (m.get(c.bmId)?.[1] ?? 0) + 1]);
    return [...m].sort((a, b) => a[1][0].localeCompare(b[1][0]));
  }, [profileAccounts]);
  const pixelBms = useMemo(() => {
    const m = new Map<string, [string, number]>();
    for (const p of allPixels) for (const b of p.bms) m.set(b.id, [b.name, (m.get(b.id)?.[1] ?? 0) + 1]);
    return [...m].sort((a, b) => a[1][0].localeCompare(b[1][0]));
  }, [allPixels]);
  const visibleAccounts = filterAccounts(profileAccounts, { q, bm, activeOnly: false, hideExisting: false, existing: new Set(), pixels: pixelsByAccount })
    .filter((c) => matchesAccountStatus(c.status ?? (c.active ? "ativa" : null), accountStatus) && (!withoutPixel || !pixelsByAccount.get(c.fb)?.length));
  const groups = useMemo(() => {
    const m = new Map<string, [string, TargetAccount[]]>();
    for (const c of visibleAccounts) m.set(c.bmId ?? "", [c.bmName ?? "Sem BM", [...(m.get(c.bmId ?? "")?.[1] ?? []), c]]);
    return [...m].sort((a, b) => (a[0] ? 1 : 0) - (b[0] ? 1 : 0) || a[1][0].localeCompare(b[1][0])); // "Sem BM" first
  }, [visibleAccounts]);

  const openShare = (kind: ShareKind, pixelId: string | null, checked: string[] = []) => setShareTarget({ kind, pixelId, checked });
  const switchTab = (a: "pixels" | "contas" | "catalogos") => { setQ(""); if (a === "catalogos" && tab !== a) setCat((c) => ({ ...c, loading: true })); updateParams({ tab: a === "contas" ? "accounts" : a === "catalogos" ? "catalogs" : null, q: null, open: null }); };
  const toggleOpen = (id: string) => updateParams({ open: openId === id ? null : id });

  const noBmCount = profileAccounts.filter((c) => !c.bmId).length;
  const currentProfile = profiles.find((p) => p.id === profile);
  const bmOptions = (bmEntries: [string, [string, number]][], includeNoBm: boolean) => [
    { id: "", searchText: "Todas as BMs", content: "Todas as BMs" },
    ...bmEntries.map(([id, [name, n]]) => ({ id, searchText: `${name} ${id}`, content: <span className="min-w-0 break-words">{name} ({n})</span> })),
    ...(includeNoBm ? [{ id: NO_BM, searchText: "Sem BM", content: "Sem BM" }] : []),
  ];
  const bmLabel = bm === NO_BM ? "Sem BM" : (tab === "pixels" ? pixelBms : accountBms).find(([id]) => id === bm)?.[1][0] ?? "Todas as BMs";

  const accountRow = (c: TargetAccount) => {
    const px = pixelsByAccount.get(c.fb) ?? [];
    const on = openId === `act_${c.fb}`;
    return (
      <li key={c.fb} className={cn(on && "bg-muted/30")}>
        <div className={cn(rowClass, COLS_C)}>
          <div className="flex min-w-0 flex-col @xl:col-span-3 @4xl:col-span-1">
            <button type="button" aria-expanded={on} onClick={() => toggleOpen(`act_${c.fb}`)} className={nameButton}>
              <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />
              <span className="min-w-0 break-words">{c.name}</span>
            </button>
            <div className="relative z-10 pl-5.5"><CopyIdChip id={`act_${c.fb}`} /></div>
          </div>
          <div className={cn(cellClass, "text-xs @max-4xl:self-center @xl:@max-4xl:pl-5.5")}>{c.bmName ? <span className="break-words">{c.bmName}</span> : <span className="text-muted-foreground">Sem BM</span>}</div>
          <div className={cn(cellClass, "@max-4xl:self-center")}>{px.length ? <span className="text-xs tabular-nums">{plural(px.length, "pixel", "pixels")}</span> : <NoPixelBadge />}</div>
          <div className={cn(cellClass, "w-full @xl:col-start-4 @xl:row-start-1 @4xl:col-start-auto @4xl:row-start-auto")}>
            {isOwner && !!allPixels.length && (
              <Button variant="outline" className="h-8 w-full gap-1.5 px-2.5 text-sm" aria-label={`Compartilhar um pixel com a conta ${c.name}`} onClick={() => openShare("contas", null, [c.fb])}>
                <IconShare /> Compartilhar
              </Button>
            )}
          </div>
        </div>
        {on && (
          <div role="region" aria-label={c.name} className="border-t p-3 motion-safe:animate-in motion-safe:fade-in-0">
            {!px.length ? <p className="text-sm text-muted-foreground">Nenhum pixel</p> : (
              <ul className="flex flex-col gap-2">
                {px.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium break-words">{p.name}</span>
                    <CopyIdChip id={p.id} />
                    <StateBadge s={states[p.id]} />
                    {meta[p.id]?.owner && <span className="text-xs text-muted-foreground">BM do pixel: {meta[p.id]!.owner!.name}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {showNotice && noBmCount > 0 && accountBms.length > 0 && (
        <div role="status" className="flex h-10 items-center gap-2 rounded-[10px] border border-warning/30 bg-warning/10 px-3 text-[13px] text-warning">
          <TriangleAlert className="size-4 shrink-0" />
          <span>{noBmCount} {noBmCount === 1 ? "conta sem BM" : "contas sem BM"}</span>
          <button type="button" className="font-medium text-primary hover:underline" onClick={() => { setQ(""); updateParams({ tab: "accounts", q: null, open: null }); setBm(NO_BM); }}>Ver contas</button>
          <button type="button" aria-label="Fechar aviso" className="ml-auto text-warning/70 hover:text-warning" onClick={() => setShowNotice(false)}><X className="size-4" /></button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {tab === "catalogos" ? (
          <Tip text="Os catálogos aparecem de todos os seus perfis.">
            <span tabIndex={0} className="inline-flex min-h-9 min-w-0 cursor-help items-center gap-2 rounded-md border border-input px-3 text-sm font-medium shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <IconUsers className="size-4 shrink-0 text-muted-foreground" />Todos os perfis<span className="sr-only">. Os catálogos aparecem de todos os seus perfis.</span>
            </span>
          </Tip>
        ) : <SearchPicker
          aria={`Perfil: ${currentProfile?.name ?? "Todos os perfis"}`} className="sm:w-auto sm:max-w-xs" placeholder="Nome do perfil" searchAriaLabel="Buscar perfil" noResultsText="Nenhum perfil"
          content={<span className="flex min-w-0 items-center gap-2">{currentProfile ? <Avatar name={currentProfile.name} /> : <IconUsers className="size-4 shrink-0 text-muted-foreground" />}<span className="min-w-0 font-medium break-words">Perfil: {currentProfile?.name ?? "Todos os perfis"}</span></span>}
          options={[
            { id: "", searchText: "Todos os perfis", content: <><IconUsers className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 break-words">Todos os perfis</span>{!currentProfile && <IconCheck className="size-3.5 shrink-0 text-primary" />}</> },
            ...profiles.map((p) => ({ id: p.id, searchText: p.name, content: <><Avatar name={p.name} /><span className="min-w-0 flex-1 break-words">{p.name}</span>{p.id === profile && <IconCheck className="size-3.5 shrink-0 text-primary" />}</> })),
          ]}
          // "Todos os perfis" becomes ?perfil=todos when there is only one profile (it would be the default)
          onSelect={(id) => { setBm(""); updateParams({ perfil: id || (profiles.length === 1 ? "todos" : null), open: null }); }}
        />}
        <div role="tablist" className="inline-flex h-9 w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground">
          {([["pixels", "Pixels"], ["contas", "Contas"], ["catalogos", "Catálogos"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => switchTab(id)} className="inline-flex h-[calc(100%-1px)] cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap outline-none transition-[color,box-shadow] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-selected:border-input aria-selected:bg-input/30 aria-selected:text-foreground aria-selected:shadow-sm">{label}</button>
          ))}
        </div>
        <span className="ml-auto flex items-center gap-2">
          {tab !== "catalogos" ? <UpdatedAgo iso={readAt} /> : cat.at && <UpdatedAgo key={cat.at} iso={cat.at} />}
          <Button variant="outline" size="icon" aria-label="Atualizar" title="Atualizar" disabled={loading} onClick={reload}><IconRefresh className={cn(loading && "animate-spin")} /></Button>
        </span>
      </div>

      {showReadInfo && tab !== "catalogos" && (
        <div className="flex min-h-9 flex-col gap-2 rounded-md border bg-muted/40 text-sm">
          <div className="flex items-start gap-2 py-[3px] pr-[3px] pl-3">
            <div role="status" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <DotSeparated className="min-h-7">
              {[
                <Tip key="n" text="Os pixels vêm da sincronização de cada perfil; a situação e a BM são lidas na Meta ao abrir esta tela." className="leading-relaxed">
                  <button type="button" className="min-h-6 cursor-help rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{plural(profileAccounts.length, "conta lida", "contas lidas")}</button>
                </Tip>,
                <span key="t" suppressHydrationWarning>Lido às {new Date(readAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>,
                failed && <span key="f" className="text-warning">A Meta não respondeu para algum perfil; confira o token em Perfis Facebook</span>,
              ]}
            </DotSeparated>
            </div>
            <span className="flex min-h-7 shrink-0 items-center gap-1">
              <Button variant="outline" className="h-7 gap-1.5 px-2.5 text-sm" disabled={pending} onClick={reload}><IconRefresh className={cn(pending && "animate-spin")} /> Ler de novo</Button>
              <button type="button" aria-label="Fechar" onClick={() => setShowReadInfo(false)} className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"><IconX className="size-4" /></button>
            </span>
          </div>
        </div>
      )}

      {tab === "catalogos" ? (
        <CatalogsTab
          q={q} setSearch={setSearch} openId={openId} toggle={toggleOpen} withoutPixel={withoutPixel} grouped={grouped} updateParams={updateParams} reloadKey={reloadKey} isOwner={isOwner} loading={cat.loading} setReadState={setCat}
          onShare={(id) => openShare("catalogos", null, [id])}
        />
      ) : (<>
      <div className="flex flex-wrap items-center gap-2">
        {tab === "pixels" && (
          <>
            <div role="group" aria-label="Quais pixels" className="flex w-fit items-center rounded-md">
              {([["uso", "Em uso", inUseCount], ["todos", "Todos", searched.length]] as const).map(([id, label, n]) => (
                <button key={id} type="button" role="radio" aria-checked={effectiveInUse === id} onClick={() => setInUseFilter(id)} className={cn(joinedToggle, "h-9")}>{label} {n}</button>
              ))}
            </div>
            <Tip text="Usado em fila nos últimos 30 dias ou com evento nos últimos 7." className="leading-relaxed">
              <button type="button" aria-label="O que é em uso" className="-my-1 -mr-1 ml-1 grid size-6 cursor-pointer place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"><IconHelpCircle className="size-3.5" /></button>
            </Tip>
          </>
        )}
        <label className={tab === "pixels" ? "relative w-full sm:w-auto sm:min-w-56 sm:flex-1" : "relative w-full sm:w-64"}>
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search" value={q} maxLength={200} onChange={(e) => setSearch(e.target.value)} className={searchInput}
            placeholder={tab === "pixels" ? "Pixel, BM ou conta" : "Conta, BM ou pixel"}
            aria-label={tab === "pixels" ? "Buscar pixel, BM ou conta pelo nome ou ID" : "Buscar conta, BM ou pixel pelo nome ou ID"}
          />
        </label>
        {tab === "pixels" ? (
          <>
            <Select aria-label="Situação" className={cn(selectClass, "h-9 w-44")} value={stateFilter} onChange={(e) => setStateFilter(e.target.value as "" | PixelState | "sem")}>
              <option value="">Situação: todas</option>
              {(["recebendo", "parado", "nunca", "indisponivel"] as const).map((k) => <option key={k} value={k}>{PIXEL_STATE_LABEL[k]}</option>)}
              <option value="sem">{NO_INFO}</option>
            </Select>
            <SearchPicker
              aria={`BM do pixel: ${bmLabel}`} className="sm:w-48" placeholder="Nome ou ID da BM" searchAriaLabel="Buscar BM pelo nome ou ID" noResultsText="Nenhuma BM"
              content={<span className="min-w-0 truncate">{bmLabel}</span>} options={bmOptions(pixelBms, allPixels.some((p) => !p.bms.length))} onSelect={setBm}
            />
            {/* as in the reference: the list says "Problemas primeiro" etc. and the trigger, "Ordem: …" */}
            <Select aria-label="Ordem" className={cn(selectClass, "h-9")} value={sortOrder} onChange={(e) => setSortOrder(e.target.value as SortOrder)}
              renderValue={(v: string) => `Ordem: ${({ problemas: "Problemas", recente: "Evento mais recente", contas: "Mais contas", nome: "Nome" } as Record<string, string>)[v]}`}>
              <option value="problemas">Problemas primeiro</option>
              <option value="recente">Evento mais recente</option>
              <option value="contas">Mais contas</option>
              <option value="nome">Nome</option>
            </Select>
          </>
        ) : (
          <>
            <Select aria-label="Situação" className={cn(selectClass, "h-9 w-40")} value={accountStatus} onChange={(e) => setAccountStatus(e.target.value as AccountStatusFilter)}>
              <option value="ativas">Ativas</option>
              <option value="desativadas">Desativadas</option>
              <option value="pendencia">Com pendência</option>
              <option value="todas">Todas</option>
            </Select>
            {!grouped && <SearchPicker
              aria={`BM: ${bmLabel}`} className="sm:w-48" placeholder="Nome ou ID da BM" searchAriaLabel="Buscar BM pelo nome ou ID" noResultsText="Nenhuma BM"
              content={<span className="min-w-0 truncate">{bmLabel}</span>} options={bmOptions(accountBms, noBmCount > 0)} onSelect={setBm}
            />}
            <Button variant="outline" className={toggleButton} aria-pressed={withoutPixel} onClick={() => updateParams({ withoutPixel: withoutPixel ? null : "1" })}>Sem pixel</Button>
            <Button variant="outline" className={toggleButton} aria-pressed={grouped} onClick={() => { if (!grouped) setBm(""); updateParams({ group: grouped ? null : "bm", open: null }); }}>Agrupar por BM</Button>
            <span className="ml-auto text-xs leading-4 text-muted-foreground tabular-nums">{grouped ? plural(groups.length, "BM", "BMs") : plural(visibleAccounts.length, "conta", "contas")}</span>
          </>
        )}
      </div>

      <section className="@container flex flex-col">
        <h1 className="sr-only">Pixels</h1>
        {tab === "pixels" ? (
          !pixels.length ? (
            t ? (
              <div className={emptyClass}><span>Nenhum pixel para essa busca</span><Button variant="outline" className="h-8" onClick={() => setSearch("")}>Limpar busca</Button></div>
            ) : (
              <div className="p-6">
                <EmptyState icon={Radar} title={profileRows.length ? "Nada encontrado" : "Nenhum pixel ainda"} text={profileRows.length ? "Ajuste os filtros." : "Os pixels aparecem aqui depois de sincronizar os perfis."} />
              </div>
            )
          ) : (
            <>
              <div className={cn(headerRow, COLS)}><span className="pl-5.5">Pixel</span><span>Situação</span><span>Onde está</span><span className="sr-only">Compartilhar</span></div>
              <ul className="divide-y rounded-lg border">
                {pixels.map((p) => {
                  const on = openId === p.id;
                  return (
                    <li key={p.id} className={cn(on && "bg-muted/30")}>
                      <div className={cn(rowClass, "@4xl:min-h-16", COLS)}>
                        <div className="flex min-w-0 flex-col col-span-2 @4xl:col-span-1">
                          <button type="button" aria-expanded={on} onClick={() => toggleOpen(p.id)} className={nameButton}>
                            <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />
                            <span className="min-w-0 break-words">{p.name}</span>
                          </button>
                          <div className="relative z-10 pl-5.5"><span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground"><span className="break-words">{p.bms.length ? p.bms.map((b) => b.name).join(", ") : "Sem BM"}</span></span></div>
                        </div>
                        <div className={cn(cellClass, "@xl:@max-4xl:pl-5.5 @max-4xl:self-center")}><StateBadge s={states[p.id]} /></div>
                        <div className={cn(cellClass, "text-xs text-muted-foreground tabular-nums @max-4xl:self-center")}>
                          <DotSeparated>{[plural(p.accounts.length, "conta", "contas"), p.bms.length ? plural(p.bms.length, "BM", "BMs") : "nenhuma BM"]}</DotSeparated>
                        </div>
                        <div className={cn(cellClass, "w-full col-span-2 @xl:col-span-1 @xl:col-start-3 @xl:row-start-1 @4xl:col-start-auto @4xl:row-start-auto")}>{isOwner && <ShareMenu name={p.name} onPick={(tp) => openShare(tp, p.id)} />}</div>
                      </div>
                      {on && <OpenPixelPanel p={p} usage={jobUsage[p.id]} lastEvent={meta[p.id]?.lastEvent ?? null} now={now} />}
                    </li>
                  );
                })}
              </ul>
            </>
          )
        ) : !visibleAccounts.length ? (
          <div className={emptyClass}>Nenhuma conta</div>
        ) : !grouped ? (
          <>
            <div className={cn(headerRow, COLS_C)}><span className="pl-5.5">Conta</span><span>BM</span><span>Pixels</span><span className="sr-only">Compartilhar</span></div>
            <ul className="divide-y rounded-lg border">{visibleAccounts.map(accountRow)}</ul>
          </>
        ) : (
          <ul className="divide-y rounded-lg border">
            {groups.map(([bmId, [name, groupAccounts]]) => {
              const on = openId === `bm_${bmId}`;
              const withoutPixelCount = groupAccounts.filter((c) => !pixelsByAccount.get(c.fb)?.length).length;
              return (
                <li key={bmId} className={cn(on && "bg-muted/30")}>
                  <div className={cn(rowClass, "grid-cols-1 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1.4fr)_minmax(0,1.2fr)]")}>
                    <div className="flex min-w-0 flex-col">
                      <button type="button" aria-expanded={on} onClick={() => toggleOpen(`bm_${bmId}`)} className={nameButton}>
                        <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />
                        <span className="min-w-0 break-words">{name}</span>
                      </button>
                      {bmId && <div className="relative z-10 pl-5.5"><CopyIdChip id={bmId} /></div>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs sm:min-h-8">
                      <span className="tabular-nums">{plural(groupAccounts.length, "conta", "contas")}</span>
                      {withoutPixelCount > 0 && <span className={cn(BADGE_BASE, STATE_BADGE.parado)}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />{withoutPixelCount} sem pixel</span>}
                    </div>
                    <div className={cn(cellClass, "sm:min-h-8")} />
                  </div>
                  {on && (
                    <div role="region" aria-label={name} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
                      <ul className="divide-y rounded-lg border">{groupAccounts.map(accountRow)}</ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </>)}

      {shareTarget && <SharePixel target={shareTarget} onClose={() => setShareTarget(null)} pixels={allPixels} accounts={profileAccounts} bms={accountBms.map(([id, [name]]) => [id, name])} />}
    </div>
  );
}

// open row region: ID, queue usage and the Accounts / BMs cards with the pixel
function OpenPixelPanel({ p, usage, lastEvent, now }: { p: Pixel; usage?: { n: number; lastUsedAt: string }; lastEvent: number | null; now: number }) {
  const [q, setQ] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);
  const t = q.trim().toLowerCase().replace(/^act_/, "");
  const accounts = p.accounts.filter((c) => (!activeOnly || c.active) && (!t || c.name.toLowerCase().includes(t) || c.id.includes(t) || !!c.bm?.toLowerCase().includes(t)));
  const card = (title: string, body: ReactNode) => (
    <section className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-medium text-muted-foreground">{title}</h3></div>
      {body}
    </section>
  );
  return (
    <div role="region" aria-label={p.name} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
      <div className="flex flex-col gap-3">
        <div className="text-xs text-muted-foreground">
          <DotSeparated>
            {[
              <CopyIdChip key="id" id={p.id} />,
              usage && <span key="n" className="tabular-nums">Usado em {plural(usage.n, "fila", "filas")} (30 dias)</span>,
              usage && <span key="u">Última fila {timeAgo(now - Date.parse(usage.lastUsedAt))}</span>,
              lastEvent && <span key="e">Último evento {timeAgo(now - lastEvent)}</span>,
            ]}
          </DotSeparated>
        </div>
        <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start">
          {/* reference columns: Accounts (and Catalogs) on the left, BMs (and Events) on the right; below lg, the order interleaves */}
          <div className={columnClass}><div className="order-1 min-w-0 lg:order-none">{card(`Contas ${p.accounts.length}`, (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative w-full sm:w-56">
                  <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input type="search" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} placeholder="Conta ou BM" aria-label="Buscar conta ou BM pelo nome ou ID" className={searchInput} />
                </label>
                <div role="group" aria-label="Situação" className="flex w-fit items-center rounded-md">
                  {([[true, "Ativas"], [false, "Todas"]] as const).map(([v, label]) => (
                    <button key={label} type="button" role="radio" aria-checked={activeOnly === v} onClick={() => setActiveOnly(v)} className={cn(joinedToggle, "h-8")}>{label}</button>
                  ))}
                </div>
              </div>
              {!accounts.length ? <p className="text-xs text-muted-foreground">Nenhuma conta</p> : (
                <ul className={listClass}>
                  {accounts.map((c) => (
                    <li key={c.id} className={listItemClass}>
                      <span className="flex min-w-0 flex-col">
                        <span className="break-words">{c.name}</span>
                        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><CopyIdChip id={`act_${c.id}`} /><span className="break-words">{c.bm ?? "Sem BM"}</span></span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ))}</div></div>
          <div className={columnClass}><div className="order-2 min-w-0 lg:order-none">{card("BMs com o pixel", p.owner ? (
            <ul className="flex flex-col divide-y">
              <li className="flex flex-col gap-1 py-1.5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm break-words">{p.owner.name}</span>
                  <span className={cn(BADGE_BASE, STATE_BADGE.recebendo)}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />Dona</span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><CopyIdChip id={p.owner.id} /></span>
              </li>
            </ul>
          ) : <p className="text-xs text-muted-foreground">{NO_INFO}</p>)}</div></div>
        </div>
      </div>
    </div>
  );
}

const SHARE_OPTIONS: [ShareKind, string][] = [["contas", "Contas"], ["bm", "Outra BM"], ["catalogos", "Catálogos"]];

function ShareMenu({ name, onPick }: { name: string; onPick: (t: ShareKind) => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={`Compartilhar o pixel ${name}`} className={cn(buttonVariants({ variant: "outline" }), "h-8 w-full gap-1.5 px-2.5 text-sm")}>
        <IconShare /> Compartilhar <IconChevronDown className="size-3.5 opacity-60" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className={cn(popoverBox, "min-w-44 rounded-[8px] p-1")}>
            {SHARE_OPTIONS.map(([tp, label]) => (
              <Menu.Item key={tp} onClick={() => onPick(tp)} className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground">{label}</Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
