"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useEffect, useState } from "react";
import { ChevronDown, PanelLeft, X } from "lucide-react";
import { IconBuildingStore, IconCirclePlusFilled, IconDashboard, IconFolder, IconLoader2, IconMenu2 } from "@/components/icons/tabler";
import { IconActivityHeartbeat } from "@/components/icons/tabler-sidebar";
import { Logo } from "@/components/logo";
import { WhatsNew } from "@/components/whats-new";
import { MENU_GROUPS, menuItems, type MenuItem } from "@/lib/menu";
import { cn } from "@/lib/utils";

const STATUS_DOT = { ok: "bg-success", parcial: "bg-warning", fora: "bg-destructive" } as const;
const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Service Status: database and Meta's Graph API, via the /api/status route (checked on the server once per minute)
function ServiceStatus() {
  const [st, setSt] = useState<{ nivel: keyof typeof STATUS_DOT; texto: string } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/status").then((r) => (r.ok ? r.json() : Promise.reject(new Error()))).catch(() => ({ nivel: "fora", texto: "Não foi possível verificar" })).then((s) => alive && setSt(s));
    void load();
    const t = setInterval(load, 5 * 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return (
    <div role="status" className="flex h-9 items-center gap-2 rounded-md border border-sidebar-border bg-card px-3 text-xs text-muted-foreground">
      <IconActivityHeartbeat className="size-3.5 shrink-0" />
      <span className={cn("size-2 shrink-0 rounded-full", st ? STATUS_DOT[st.nivel] : "animate-pulse bg-muted-foreground/40")} />
      <span className="truncate">{st?.texto ?? "Verificando o serviço..."}</span>
    </div>
  );
}

// menu collapsed on desktop (becomes an icon rail) and mobile drawer
const MenuCtx = createContext<[boolean, (v: boolean) => void]>([false, () => {}]);
const DrawerCtx = createContext<[boolean, (v: boolean) => void]>([false, () => {}]);
// Ctrl/⌘+B collapses and expands; the state is kept in the browser ("sidebar_state" = open)
export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const drawer = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
    if (localStorage.getItem("sidebar_state") === "false") setCollapsed(true);
    setLoaded(true);
    const onKey = (e: KeyboardEvent) => { if (e.key.toLowerCase() === "b" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setCollapsed((c) => !c); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { if (loaded) localStorage.setItem("sidebar_state", String(!collapsed)); }, [collapsed, loaded]);
  return <MenuCtx value={[collapsed, setCollapsed]}><DrawerCtx value={drawer}>{children}</DrawerCtx></MenuCtx>;
}

// at the top, before the title: the brand badge on mobile (navigation lives in the bottom bar)
export function SidebarToggle() {
  return (
    <Link href="/dashboard" aria-label="AdsForge: ir para o Dashboard" className={cn("-ml-1 mr-1 flex size-10 shrink-0 items-center justify-center rounded-lg md:hidden", focusRing)}>
      <Logo compact />
    </Link>
  );
}

function useMenuItems(isOwner: boolean) {
  const path = usePathname();
  const inWizard = path.startsWith("/criar-campanha");
  // in the wizard the create button disappears and "Campanhas" is active
  const items = menuItems.filter((i) => !i.hidden && (isOwner || !i.ownerOnly) && !(i.primary && inWizard));
  const isActive = (href: string) => path.startsWith(href) || (href === "/campanhas" && inWizard);
  return { path, items, isActive };
}

function CreateButton({ compact }: { compact?: boolean }) {
  return (
    <Link
      href="/criar-campanha" aria-label={compact ? "Criar nova campanha" : undefined}
      className={cn(
        "bg-brand flex shrink-0 items-center rounded-[10px] text-sm font-semibold text-white shadow-[0_4px_14px_-4px] shadow-violet-500/40 transition-[filter,box-shadow] hover:brightness-110 active:brightness-95",
        focusRing, "focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
        compact ? "size-11 justify-center" : "h-10 gap-2.5 px-3",
      )}
    >
      <IconCirclePlusFilled className="size-[18px] shrink-0" />{!compact && "Criar campanha"}
    </Link>
  );
}

// expanded menu (≥1280px and mobile drawer): 256px, 36px items, active with primary-soft background and blue icon
function FullMenu({ isOwner, mobile, onClose }: { isOwner: boolean; mobile?: boolean; onClose?: () => void }) {
  const [, setCollapsed] = use(MenuCtx);
  const { path, items, isActive } = useMenuItems(isOwner);
  // open/closed group stored in the browser ("menu-grupo-<nome>"), survives F5
  const [closed, setClosedState] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const stored = Object.fromEntries(Object.keys(MENU_GROUPS).flatMap((g) => { const v = localStorage.getItem(`menu-grupo-${g}`); return v === null ? [] : [[g, v === "fechado"]]; }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
    setClosedState(stored);
  }, []);
  const setClosed = (g: string, v: boolean) => { setClosedState((c) => ({ ...c, [g]: v })); localStorage.setItem(`menu-grupo-${g}`, v ? "fechado" : "aberto"); };
  const [closedHere, setClosedHere] = useState<Record<string, string>>({}); // group closed by the user on one of its screens: stores which screen

  const itemHeight = mobile ? "h-11" : "h-9";
  const link = ({ label, href, icon: Icon, badge }: MenuItem, nested = false) => {
    const on = isActive(href);
    return (
      <Link
        key={href} href={href} aria-current={on ? "page" : undefined}
        className={cn(
          "flex shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors", focusRing,
          nested ? (mobile ? "h-10" : "h-8") : itemHeight,
          on ? "bg-primary-soft font-medium text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      >
        <Icon className={cn("size-[18px] shrink-0", on && "text-link")} />
        <span className="truncate">{label}</span>
        {badge && <span className="ml-auto rounded bg-warning-soft px-1.5 text-[10px] leading-5 font-semibold text-warning">{badge}</span>}
      </Link>
    );
  };

  // groups by section; "Aprendizado" goes to the menu footer
  const blocks: { section?: string; nodes: React.ReactNode[] }[] = [];
  const footer: React.ReactNode[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.primary) continue;
    if (it.section === "Aprendizado") { footer.push(link(it)); continue; }
    if (!blocks.length || it.section !== blocks[blocks.length - 1].section) blocks.push({ section: it.section, nodes: [] });
    const nodes = blocks[blocks.length - 1].nodes;
    if (!it.group) { nodes.push(link(it)); continue; }
    const g = it.group;
    const kids: MenuItem[] = [];
    while (i < items.length && items[i].group === g) kids.push(items[i++]);
    i--;
    const GIcon = MENU_GROUPS[g];
    // on a screen of the group it opens by itself (closing it there only applies to that screen); outside it the stored state applies, which starts closed
    const childActive = kids.some((k) => path.startsWith(k.href));
    const isOpen = childActive ? closedHere[g] !== path : closed[g] === false;
    nodes.push(
      <div key={`g-${g}`}>
        <button
          type="button" aria-expanded={isOpen} onClick={() => (childActive ? setClosedHere((f) => ({ ...f, [g]: isOpen ? path : "" })) : setClosed(g, isOpen))}
          className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors", focusRing, itemHeight, !isOpen && childActive ? "bg-primary-soft font-medium text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground")}
        >
          {GIcon && <GIcon className={cn("size-[18px] shrink-0", !isOpen && childActive && "text-link")} />}
          <span className="flex-1 truncate text-left">{g}</span>
          <ChevronDown className={cn("size-4 text-subtle-foreground transition-transform duration-200", !isOpen && "-rotate-90")} />
        </button>
        <div inert={!isOpen} className={cn("grid transition-[grid-template-rows] duration-200 ease-out", isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className="min-h-0 overflow-hidden">
            <div className="mt-0.5 ml-[19px] flex flex-col gap-0.5 border-l border-sidebar-border pl-2">
              {kids.map((k) => link(k, true))}
            </div>
          </div>
        </div>
      </div>,
    );
  }

  return (
    <div className="flex h-full w-64 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 px-4">
        <Link href="/dashboard" className={cn("rounded-md p-1 -m-1", focusRing)}><Logo /></Link>
        {mobile
          ? <button type="button" aria-label="Fechar menu" onClick={onClose} className={cn("flex size-10 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground", focusRing)}><X className="size-5" /></button>
          : <button type="button" onClick={() => setCollapsed(true)} aria-label="Recolher o menu (Ctrl+B)" title="Recolher o menu (Ctrl+B)" className={cn("flex size-8 items-center justify-center rounded-md text-subtle-foreground hover:bg-sidebar-accent hover:text-foreground", focusRing)}><PanelLeft className="size-4" /></button>}
      </div>
      <div className="px-3 pb-3">{!path.startsWith("/criar-campanha") && <CreateButton />}</div>
      <nav aria-label="Menu principal" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3">
        {blocks.map((b, n) => (
          <div key={b.section ?? `top-${n}`} className="flex flex-col gap-0.5">
            {b.section && <p className="mt-5 mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-subtle-foreground uppercase">{b.section}</p>}
            {b.nodes}
          </div>
        ))}
        <div className="mt-auto flex flex-col gap-0.5 pt-6">{footer}</div>
        <div className="mt-3"><WhatsNew /></div>
        <div className="mt-3"><ServiceStatus /></div>
      </nav>
    </div>
  );
}

// icon rail (768–1279px, or collapsed on desktop): 72px, 20px icon with a short label below
function Rail({ isOwner }: { isOwner: boolean }) {
  const [collapsed, setCollapsed] = use(MenuCtx);
  const { path, items, isActive } = useMenuItems(isOwner);
  const visible = items.filter((i) => !i.primary);
  return (
    <div className="flex h-full w-[72px] flex-col items-center">
      <Link href="/dashboard" aria-label="AdsForge: ir para o Dashboard" className={cn("mt-3 flex size-12 items-center justify-center rounded-lg", focusRing)}><Logo compact /></Link>
      {!path.startsWith("/criar-campanha") && <div className="mt-2 mb-1"><CreateButton compact /></div>}
      <nav aria-label="Menu principal" className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto px-2 py-2">
        {visible.map(({ label, shortLabel, href, icon: Icon, section }, n) => {
          const on = isActive(href);
          const separated = section === "Aprendizado" && visible[n - 1]?.section !== "Aprendizado";
          return (
            <Link
              key={href} href={href} aria-current={on ? "page" : undefined} title={label}
              className={cn("flex w-14 shrink-0 flex-col items-center gap-1 rounded-md py-1.5 text-[10px] leading-3 transition-colors", focusRing, separated && "mt-auto",
                on ? "bg-primary-soft font-medium text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground")}
            >
              <Icon className={cn("size-5", on && "text-link")} />
              <span className="w-full truncate text-center">{shortLabel ?? label}</span>
            </Link>
          );
        })}
        {/* on collapsed desktop, a button expands it again; between 768 and 1279px the full menu doesn't fit */}
        {collapsed && (
          <button type="button" onClick={() => setCollapsed(false)} aria-label="Expandir o menu (Ctrl+B)" title="Expandir o menu (Ctrl+B)" className={cn("mt-2 hidden size-10 shrink-0 items-center justify-center rounded-md text-subtle-foreground hover:bg-sidebar-accent hover:text-foreground xl:flex", focusRing)}>
            <PanelLeft className="size-4" />
          </button>
        )}
      </nav>
    </div>
  );
}

// mobile (<768px): 256px drawer that slides in from the left; tapping a link or outside closes it
function Drawer({ isOwner }: { isOwner: boolean }) {
  const [drawer, setDrawer] = use(DrawerCtx);
  const path = usePathname();
  useEffect(() => { setDrawer(false); }, [path, setDrawer]);
  if (!drawer) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-[55] md:hidden" onKeyDown={(e) => e.key === "Escape" && setDrawer(false)}>
      <div className="absolute inset-0 bg-black/50 animate-in fade-in-0 duration-150" onClick={() => setDrawer(false)} />
      <div className="absolute inset-y-0 left-0 bg-sidebar pb-[env(safe-area-inset-bottom)] shadow-xl animate-in slide-in-from-left duration-300 ease-out" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setDrawer(false); }}>
        <FullMenu isOwner={isOwner} mobile onClose={() => setDrawer(false)} />
      </div>
    </div>
  );
}

export function Sidebar({ isOwner }: { isOwner: boolean }) {
  const [collapsed] = use(MenuCtx);
  return (
    <>
      {/* rail: always at 768–1279px; on desktop only when collapsed */}
      <aside className={cn("sticky top-0 hidden h-svh shrink-0 bg-sidebar md:block", !collapsed && "xl:hidden")}><Rail isOwner={isOwner} /></aside>
      <aside className={cn("sticky top-0 hidden h-svh shrink-0 bg-sidebar", !collapsed && "xl:block")}><FullMenu isOwner={isOwner} /></aside>
      <Drawer isOwner={isOwner} />
    </>
  );
}

// mobile bottom bar (<768px): the monitoring screens + Menu (opens the drawer with the rest)
const TABS = [
  { label: "Início", href: "/dashboard", icon: IconDashboard },
  { label: "Fila", href: "/fila", icon: IconLoader2 },
  { label: "Campanhas", href: "/campanhas", icon: IconFolder },
  { label: "Contas", href: "/contas", icon: IconBuildingStore },
];
export function BottomBar() {
  const path = usePathname();
  const [drawer, setDrawer] = use(DrawerCtx);
  // in the wizard the bar gives way to the step's own Voltar/Continuar buttons
  if (path.startsWith("/criar-campanha")) return null;
  const tabClass = (on: boolean) => cn("flex min-w-0 flex-1 flex-col items-center gap-1 pt-1.5 pb-1 text-[11px] font-medium", focusRing, on ? "text-foreground" : "text-muted-foreground");
  const pillClass = (on: boolean) => cn("flex h-7 w-14 items-center justify-center rounded-full transition-colors", on && "bg-primary-soft text-link");
  return (
    <nav aria-label="Navegação principal" className="fixed inset-x-0 bottom-0 z-50 flex border-t border-sidebar-border bg-sidebar/95 px-1 pb-[max(env(safe-area-inset-bottom),6px)] backdrop-blur md:hidden">
      {TABS.map(({ label, href, icon: Icon }) => {
        const on = !drawer && path.startsWith(href);
        return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={tabClass(on)}><span className={pillClass(on)}><Icon className="size-5" /></span>{label}</Link>;
      })}
      <button type="button" onClick={() => setDrawer(true)} aria-expanded={drawer} className={tabClass(drawer)}><span className={pillClass(drawer)}><IconMenu2 className="size-5" /></span>Menu</button>
    </nav>
  );
}
