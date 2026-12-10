"use client";
import { Boxes, Building2, Clock, FileText, Filter, GraduationCap, LayoutGrid, List, Loader2, MoreHorizontal, Pencil, Plus, RefreshCw, Search, ShieldCheck, Target, Trash2 } from "lucide-react";
import Link from "next/link";
import { OnboardingVideo } from "@/components/onboarding-video";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { UNAVAILABLE } from "@/components/unavailable";
import { IconRefresh, IconTargetArrow, IconTrash, IconUser } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campaigns";
import { IconNetwork, IconStarFilled } from "@/components/icons/tabler-connections";
import { IconId } from "@/components/icons/tabler-profiles-bm";
import type { ProxyMode, ProxyProtocol, ProxyRow, ProxySettingsRow } from "@/lib/db-types";
import { cn } from "@/lib/utils";
import { syncProfile } from "./actions";
import { ConnectModal, type Preset } from "./connect-modal";
import { UpdateToken, EditModal } from "./edit-modal";
import { errorText } from "./errors";
import { ProxyManager } from "./proxy-manager";
import { DeleteModal } from "./remove-button";
import { ConnectionTutorial } from "./connection-tutorial";
import { Select } from "@/components/app/select";

export type ConnectionAppRow = {
  id: string;
  label: string;
  appId: string | null;
  isDefault: boolean;
  active: boolean;
  status: "ok" | "expired" | "error";
  lastError: string | null;
  lastUsedAt: string | null;
  createdAt: string;
};

export type ConnectionRow = {
  id: string; kind: "profile" | "system_user" | "app"; name: string; fbName: string | null; businessId: string | null; appId: string | null;
  permissions: string[]; status: "ok" | "expired" | "error"; lastError: string | null; lastSyncAt: string | null; createdAt: string | null; accounts: number; pages: number;
  appsCount: number;
  apps: ConnectionAppRow[];
  proxyMode: ProxyMode;
  proxyId: string | null;
  proxyLabel: string | null;
  blockIpLeak: boolean;
  customProxy: { protocol: ProxyProtocol; host: string; port: string; country: string; hasAuth: boolean } | null;
};

// Facebook App and login show as "Perfil", as in the reference
const KIND_LABEL = { profile: "Perfil", system_user: "Usuário do sistema", app: "Perfil" } as const;
const STATUS = {
  ok: { label: "Ativa", cls: "bg-success/15 text-success" },
  expired: { label: "Expirada", cls: "bg-warning/15 text-warning" },
  error: { label: "Erro", cls: "bg-destructive/15 text-destructive" },
} as const;
const SEEN = "conexoes-tutorial-visto";
// card badge measured on the reference: h-5, px-1.5, border, 10px/500 and 12px icon
const badge = "h-5 items-center gap-1 border border-primary/20 bg-primary/10 px-1.5 py-0 text-[10px] text-primary [&>svg]:size-3";
// "01/12/2026 às 05:20", like the reference
const when = (d: string | null) => (d ? `${new Date(d).toLocaleDateString("pt-BR")} às ${new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "nunca");
// a single letter, like the reference ("TESTE — Perfil fake" becomes "T")
const initial = (n: string) => n.trim().charAt(0).toUpperCase();
const subName = (c: ConnectionRow) => (c.businessId ? `BM ${c.businessId}` : c.appId ? `App ${c.appId}` : KIND_LABEL[c.kind]);
// 2nd line of the profile: the Facebook account name with the user icon, as in the reference (without it, the kind)
const SubName = ({ c }: { c: ConnectionRow }) => (c.fbName ? <span className="inline-flex min-w-0 items-center gap-1"><IconUser className="size-3 shrink-0" /><span className="truncate">{c.fbName}</span></span> : <>{subName(c)}</>);
const nApps = (c: ConnectionRow) => c.appsCount;
const pixelsHref = (c: ConnectionRow) => `/pixels?perfil=${c.id}`;

function Badge({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", cls)}>{children}</span>;
}

// profile photo (server route that redirects to Meta's CDN); with no photo or on error, the initial is shown
function Avatar({ c, size }: { c: ConnectionRow; size: "card" | "lista" }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // the SSR photo may fail before hydration, without onError: checked on mount
  useEffect(() => { if (img.current?.complete && img.current.naturalWidth === 0) setFailed(true); }, []);
  return (
    <span className={cn("relative flex shrink-0 overflow-hidden rounded-full", size === "card" ? "size-10 border-2 border-primary/20" : "size-9 border border-border/60")}>
      <span className="flex size-full items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initial(c.name) || <Building2 className="size-4" />}</span>
      {/* eslint-disable-next-line @next/next/no-img-element -- next/image pediria remotePatterns no next.config */}
      {!failed && <img ref={img} src={`/conexoes/foto/${c.id}`} alt={c.name} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="absolute inset-0 aspect-square size-full object-cover" />}
    </span>
  );
}

const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-secondary [&_svg]:size-4 [&_svg]:text-muted-foreground";

// ⋯ "Ações do perfil" menu of the List (same pattern as the accounts menu: portal, Esc and outside click close it)
function ProfileMenu({ c, busy, onEdit, onSync, onProxy, onDelete }: { c: ConnectionRow; busy: boolean; onEdit: () => void; onSync: () => void; onProxy: () => void; onDelete: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!pos) return;
    const t = requestAnimationFrame(() => setShown(true));
    const close = () => { setShown(false); setPos(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); btn.current?.focus(); } };
    const click = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-perfil-menu]") && !btn.current?.contains(e.target as Node)) close(); };
    document.addEventListener("keydown", key); document.addEventListener("mousedown", click);
    window.addEventListener("scroll", close, true); window.addEventListener("resize", close);
    return () => { cancelAnimationFrame(t); document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [pos]);
  const close = () => { setShown(false); setPos(null); };
  const run = (f: () => void) => () => { close(); f(); };
  return (
    <>
      <button
        ref={btn} type="button" aria-label="Ações do perfil" title="Ações do perfil" aria-haspopup="menu" aria-expanded={!!pos}
        onClick={() => { if (pos) return close(); const r = btn.current!.getBoundingClientRect(); setPos({ top: r.bottom + 4, right: window.innerWidth - r.right }); }}
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
      ><MoreHorizontal className="size-4" /></button>
      {pos && createPortal(
        <div data-perfil-menu role="menu" style={{ top: pos.top, right: pos.right }}
          className={`fixed z-50 w-48 rounded-xl border border-foreground/10 bg-card p-1 shadow-2xl transition duration-150 ${shown ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`}>
          <button role="menuitem" className={item} onClick={run(onEdit)}><Pencil /> Editar</button>
          <button role="menuitem" className={item} disabled={busy} onClick={run(onSync)}><RefreshCw /> Sincronizar</button>
          <Link role="menuitem" className={item} href={pixelsHref(c)} onClick={close}><Target /> Pixels</Link>
          <button role="menuitem" className={item} onClick={run(onProxy)}><IconNetwork /> Configurar proxy</button>
          <div role="separator" className="my-1 h-px bg-foreground/8" />
          <button role="menuitem" className={`${item} text-destructive hover:bg-destructive/10 [&_svg]:text-destructive`} onClick={run(onDelete)}><Trash2 /> Excluir</button>
        </div>,
        document.body,
      )}
    </>
  );
}

type Mode = "cards" | "lista";

export function ConnectionsView({
  rows,
  isOwner,
  error,
  name,
  proxies,
  proxySettings,
  initialTab = "perfis",
}: {
  rows: ConnectionRow[];
  isOwner: boolean;
  error?: string;
  name: string;
  proxies: ProxyRow[];
  proxySettings: ProxySettingsRow;
  initialTab?: "perfis" | "proxies";
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"perfis" | "proxies">(initialTab);
  const [view, setViewState] = useState<Mode>("cards");
  const [q, setQ] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [connect, setConnect] = useState<Preset | null>(null);
  const [edit, setEdit] = useState<{ id: string; step: number } | null>(null);
  const [fProxy, setFProxy] = useState("");
  const [token, setToken] = useState<{ conn: ConnectionRow; app?: ConnectionAppRow } | null>(null);
  const [remove, setRemove] = useState<ConnectionRow | null>(null);
  const [tutorial, setTutorial] = useState(false);
  const [syncId, setSyncId] = useState<string | null>(null);
  const [syncing, startSync] = useTransition();
  // preference stored in the browser; read after mount so it does not diverge from the server HTML
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (localStorage.getItem("conexoes-view") === "lista") setViewState("lista");
  }, []);
  // with no profile, the tutorial opens by itself the first time (as in the reference)
  useEffect(() => {
    if (rows.length || !isOwner || localStorage.getItem(SEEN)) return;
    localStorage.setItem(SEEN, "1");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTutorial(true);
  }, [rows.length, isOwner]);
  const setView = (v: Mode) => { setViewState(v); localStorage.setItem("conexoes-view", v); };
  const shown = rows.filter((r) => {
    if (fStatus && r.status !== fStatus) return false;
    if (fProxy === "com" && r.proxyMode === "none") return false;
    if (fProxy === "sem" && r.proxyMode !== "none") return false;
    return `${r.name} ${r.fbName ?? ""} ${KIND_LABEL[r.kind]} ${r.proxyLabel ?? ""}`.toLowerCase().includes(q.trim().toLowerCase());
  });
  const inUseByProxy: Record<string, number> = {};
  for (const r of rows) {
    if (r.proxyMode === "pool" && r.proxyId) inUseByProxy[r.proxyId] = (inUseByProxy[r.proxyId] ?? 0) + 1;
  }
  const notice = errorText(error);

  // one sync at a time: the tab's server actions run in a queue, so the other buttons are dimmed
  const sync = (c: ConnectionRow) => startSync(async () => { setSyncId(c.id); const fd = new FormData(); fd.set("id", c.id); await syncProfile(fd); });

  const columns: Column<ConnectionRow>[] = [
    {
      id: "name", header: "Perfil", sortable: true, sortValue: (c) => c.name,
      cell: (c) => (
        <span className="flex items-center gap-3">
          <Avatar c={c} size="lista" />
          <span>
            <span className="flex items-center gap-1.5 font-medium">{c.name}<span title={`Em uso: ${UNAVAILABLE}`} className="cursor-not-allowed"><IconStarFilled aria-label="Em uso (indisponível)" className="size-3.5 shrink-0 text-warning opacity-50" /></span></span><span className="block text-xs text-subtle-foreground"><SubName c={c} /></span></span>
        </span>
      ),
    },
    { id: "status", header: "Status", sortable: true, sortValue: (c) => STATUS[c.status].label, cell: (c) => <Badge cls={STATUS[c.status].cls}>{c.status === "ok" && "✓ "}{STATUS[c.status].label}</Badge> },
    { id: "tipo", header: "Tipo de token", sortable: true, sortValue: (c) => KIND_LABEL[c.kind], cell: (c) => <Badge cls="bg-primary/15 text-primary">{KIND_LABEL[c.kind]}</Badge> },
    { id: "contas", header: "Contas", sortable: true, sortValue: (c) => c.accounts, cell: (c) => c.accounts },
    { id: "apps", header: "Apps", sortable: true, sortValue: nApps, cell: nApps },
    { id: "paginas", header: "Páginas", sortable: true, sortValue: (c) => c.pages, cell: (c) => c.pages },
    {
      id: "proxy",
      header: "Proxy",
      sortable: true,
      sortValue: (c) => c.proxyLabel ?? "",
      cell: (c) =>
        c.proxyLabel ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            <IconNetwork className="size-3" />
            {c.proxyLabel}
          </span>
        ) : proxySettings.block_ip_leak ? (
          <span className="text-xs font-medium text-warning">Sem proxy (bloqueado)</span>
        ) : (
          <span className="text-muted-foreground">Sem proxy</span>
        ),
    },
    { id: "sync", header: "Última sync", sortable: true, sortValue: (c) => c.lastSyncAt, cell: (c) => <span className="whitespace-nowrap text-sm text-muted-foreground">{syncing && syncId === c.id ? "Sincronizando..." : when(c.lastSyncAt)}</span> },
    { id: "criado", header: "Criado em", sortable: true, sortValue: (c) => c.createdAt, cell: (c) => <span className="whitespace-nowrap text-sm text-muted-foreground">{c.createdAt ? when(c.createdAt) : "—"}</span> },
    ...(isOwner ? [{
      id: "acoes", header: "", cell: (c: ConnectionRow) => (
        <div className="flex items-center justify-end gap-2">
          <ProfileMenu c={c} busy={syncing} onEdit={() => setEdit({ id: c.id, step: 0 })} onSync={() => sync(c)} onProxy={() => setEdit({ id: c.id, step: 1 })} onDelete={() => setRemove(c)} />
        </div>
      ),
    } satisfies Column<ConnectionRow>] : []),
  ];

  return (
    <div className="space-y-6">
      {notice && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{notice}</p>}
      {isOwner && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
          <nav aria-label="Abas de Perfis Facebook" className="flex gap-6">
            <button
              type="button"
              onClick={() => setTab("perfis")}
              aria-current={tab === "perfis" ? "page" : undefined}
              className={cn(
                "flex cursor-pointer items-center gap-2 border-b-2 py-2.5 text-sm font-medium transition-colors",
                tab === "perfis" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Building2 className="size-4" />
              Perfis ({rows.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("proxies")}
              aria-current={tab === "proxies" ? "page" : undefined}
              className={cn(
                "flex cursor-pointer items-center gap-2 border-b-2 py-2.5 text-sm font-medium transition-colors",
                tab === "proxies" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <IconNetwork className="size-4" />
              Proxies ({proxies.length})
              {proxySettings.block_ip_leak && (
                <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-1.5 py-0.5 text-[10px] font-semibold text-success">
                  <ShieldCheck className="size-3" />
                  Anti-leak
                </span>
              )}
            </button>
          </nav>
        </div>
      )}

      {isOwner && tab === "proxies" ? (
        <ProxyManager proxies={proxies} settings={proxySettings} usageByProxy={inUseByProxy} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-muted-foreground">{rows.length} {rows.length === 1 ? "perfil conectado" : "perfis conectados"}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" onClick={() => setTutorial(true)} className="h-8 w-[171px] font-medium"><GraduationCap /> Tutorial de conexão</Button>
              <div className="flex h-8 rounded-[8px] bg-secondary" role="group" aria-label="Modo de exibição">
                {([["cards", "Cards", LayoutGrid], ["lista", "Lista", List]] as const).map(([id, label, Icon]) => (
                  <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3.5 text-[14px] font-medium transition-colors ${view === id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}><Icon className="size-4" /> {label}</button>
                ))}
              </div>
              {isOwner && <Button onClick={() => setConnect({})} className="h-10 w-[199px] rounded-[10px] bg-gradient-to-b from-primary to-primary/85 font-medium shadow-[0_0_18px_-4px] shadow-primary/60"><Plus /> Adicionar mais Perfis</Button>}
            </div>
          </div>

      {!rows.length ? (
        <EmptyState icon={Building2} title="Nenhum perfil ainda" text="Conecte um perfil, um usuário do sistema ou um app para sincronizar contas e páginas." action={isOwner ? <Button onClick={() => setConnect({})}><Plus /> Adicionar perfil</Button> : undefined} />
      ) : view === "lista" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <Filter className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <Select aria-label="Status" value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={`${selectClass} pl-9`}>
                <option value="">Todos os status</option>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </label>
            <label className="relative">
              <IconNetwork className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <Select aria-label="Proxy" value={fProxy} onChange={(e) => setFProxy(e.target.value)} className={`${selectClass} pl-9`}>
                <option value="">Todos os proxies</option>
                <option value="com">Com proxy</option>
                <option value="sem">Sem proxy</option>
              </Select>
            </label>
            <label className="relative ml-auto w-[300px] max-w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, usuário ou email" aria-label="Buscar por nome, usuário ou email" className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] outline-none placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40" />
            </label>
          </div>
          <DataTable id="conexoes" columns={columns} rows={shown} rowKey={(c) => c.id} />
        </div>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,330px),1fr))] gap-4 2xl:gap-6">
          {shown.map((c) => (
            <li key={c.id} className={cn("flex flex-col rounded-xl border bg-card p-4 transition-colors md:p-5", c.status === "ok" ? "border-border hover:border-primary/40" : "border-destructive/50")}>
              <div className="flex items-start gap-3">
                <Avatar c={c} size="card" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold">{c.name}</p>
                  <p className="flex truncate text-xs text-subtle-foreground"><SubName c={c} /></p>
                {/* badges below the name: in the fluid grid the column may be only 330px wide and the name must not be cut off by them */}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge cls={badge}><IconId />{KIND_LABEL[c.kind]}</Badge>
                  {/* "Em uso" marks the active profile of a profile rotation in the reference: visual only */}
                  <span aria-disabled="true" title={`Em uso: ${UNAVAILABLE}`} className="inline-flex h-5 cursor-not-allowed items-center gap-1 rounded-full border border-warning/30 bg-warning/15 px-1.5 py-0 text-[10px] font-medium whitespace-nowrap text-warning opacity-50"><IconStarFilled className="mr-0.5 size-3" />Em uso</span>
                  {c.status !== "ok" && <Badge cls={cn(badge, STATUS[c.status].cls, "border-current/30")}>{STATUS[c.status].label}</Badge>}
                </div>
                </div>
              </div>
              <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><Building2 className="size-3.5 text-primary" /><b className="font-medium">{c.accounts}</b> {c.accounts === 1 ? "conta de anúncio" : "contas de anúncio"}</span>
                <span className="inline-flex items-center gap-1.5"><Boxes className="size-3.5 text-primary" /><b className="font-medium">{nApps(c)}</b> {nApps(c) === 1 ? "app" : "apps"}</span>
                <span className="inline-flex items-center gap-1.5"><FileText className="size-3.5 text-primary" /><b className="font-medium">{c.pages}</b> pages</span>
              </p>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3.5" />Última sincronização: {when(c.lastSyncAt)}</p>
              {isOwner && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-1.5">
                  <button
                    type="button"
                    onClick={() => setEdit({ id: c.id, step: 1 })}
                    className={cn(
                      "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-accent/50 [&_svg]:size-4",
                      !c.proxyLabel && proxySettings.block_ip_leak ? "text-warning" : c.proxyLabel ? "text-primary" : "",
                    )}
                  >
                    <IconNetwork />
                    <span className="ml-1">
                      {c.proxyLabel ? c.proxyLabel : proxySettings.block_ip_leak ? "Configurar proxy (bloqueado sem proxy)" : "Usar um proxy personalizado"}
                    </span>
                  </button>
                </div>
              )}
              {c.lastError && <p className="mt-3 text-sm text-destructive">{c.lastError}</p>}
              <div className="mb-4 mt-4 flex-1 border-t border-border" />
              {isOwner && (
                <div className="flex flex-nowrap items-center gap-1.5">
                  <Button variant="outline" className="h-8 flex-1 text-[12px] font-medium" onClick={() => setEdit({ id: c.id, step: 0 })}><IconPencil className="size-3.5" /> Editar</Button>
                  <Button variant="outline" className="h-8 flex-1 text-[12px] font-medium" disabled={syncing} title="Sincronizar" onClick={() => sync(c)}>
                    {syncing && syncId === c.id ? <><Loader2 className="size-3.5 animate-spin" /> Sincronizando...</> : <><IconRefresh className="size-3.5" /> Sincronizar</>}
                  </Button>
                  <Link href={pixelsHref(c)} aria-label="Pixels" title="Pixels" className={cn(buttonVariants({ variant: "outline", size: "icon-sm" }), "h-8 w-9")}><IconTargetArrow className="size-3.5" /></Link>
                  <Button variant="outline" size="icon-sm" aria-label="Excluir perfil" title="Excluir perfil" onClick={() => setRemove(c)} className="h-8 w-9 border-destructive/40 text-destructive hover:bg-destructive/15"><IconTrash className="size-3.5" /></Button>
                </div>
              )}
            </li>
          ))}
          {!shown.length && <li className="text-sm text-muted-foreground">Nada encontrado.</li>}
        </ul>
      )}

      <div className="border-t border-border pt-6">
        <OnboardingVideo className="w-[476px] max-w-full" />
      </div>
        </>
      )}

      <ConnectModal preset={connect} proxies={proxies} proxySettings={proxySettings} onClose={() => setConnect(null)} onDone={() => { setConnect(null); router.refresh(); }} onTutorial={() => { setConnect(null); setTutorial(true); }} />
      {(() => {
        const editConn = edit ? rows.find((r) => r.id === edit.id) : null;
        return editConn ? (
          <EditModal
            key={`${editConn.id}-${edit!.step}`}
            c={editConn}
            initialStep={edit!.step}
            proxies={proxies}
            proxySettings={proxySettings}
            onClose={() => setEdit(null)}
            onDone={() => { setEdit(null); router.refresh(); }}
            onRefresh={() => router.refresh()}
            onToken={(conn, app) => setToken({ conn, app })}
          />
        ) : null;
      })()}
      {token && (
        <UpdateToken
          key={`${token.conn.id}-${token.app?.id ?? "default"}`}
          c={token.conn}
          app={token.app}
          onClose={() => setToken(null)}
          onDone={() => { setToken(null); router.refresh(); }}
        />
      )}
      <DeleteModal c={remove} onClose={() => setRemove(null)} />
      <ConnectionTutorial open={tutorial} name={name} proxies={proxies} proxySettings={proxySettings} onClose={() => setTutorial(false)} onConnected={() => router.refresh()} />
    </div>
  );
}
