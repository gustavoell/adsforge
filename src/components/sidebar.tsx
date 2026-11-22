"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Logo } from "@/components/logo";
import { MENU_GROUPS, menuItems, type MenuItem } from "@/lib/menu";
import { cn } from "@/lib/utils";

export function Sidebar({ isDono }: { isDono: boolean }) {
  const [collapsed, setCollapsed] = useState(false);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const path = usePathname();
  const items = menuItems.filter((i) => isDono || !i.donoOnly);

  const link = ({ label, href, icon: Icon, primary }: MenuItem, nested = false) => {
    const active = path.startsWith(href);
    return (
      <Link
        key={href} href={href} title={label}
        className={cn(
          "relative flex items-center gap-2.5 rounded-[8px] px-2 text-[14px] transition-colors duration-150",
          nested ? "h-7" : "h-8",
          primary
            ? "bg-brand mt-1 mb-2 h-9 rounded-[8px] px-3 font-semibold text-white shadow-md shadow-blue-600/20 hover:brightness-110"
            : active
              ? "bg-sidebar-accent text-primary"
              : "text-sidebar-foreground hover:bg-sidebar-accent/60",
          collapsed && "justify-center px-0",
        )}
      >
        {active && !primary && <span aria-hidden className={cn("absolute top-1.5 bottom-1.5 w-[3px] rounded-r bg-primary", nested ? "-left-[7px]" : "-left-2")} />}
        <Icon className="size-4 shrink-0" />
        {!collapsed && <span className="truncate">{label}</span>}
      </Link>
    );
  };

  const out: React.ReactNode[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.section && it.section !== items[i - 1]?.section && !collapsed) {
      out.push(<p key={`s-${it.section}`} className="px-2 pt-5 pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{it.section}</p>);
    }
    if (!it.group) { out.push(link(it)); continue; }
    // itens seguidos do mesmo grupo
    const g = it.group;
    const kids: MenuItem[] = [];
    while (i < items.length && items[i].group === g) kids.push(items[i++]);
    i--;
    const GIcon = MENU_GROUPS[g];
    const anyActive = kids.some((k) => path.startsWith(k.href));
    const isOpen = collapsed || (closed[g] === undefined ? true : !closed[g]);
    out.push(
      <div key={`g-${g}`} className={cn("rounded-[8px]", !collapsed && isOpen && "bg-sidebar-accent/40 pb-1")}>
        {!collapsed && (
          <button
            type="button" aria-expanded={isOpen} onClick={() => setClosed({ ...closed, [g]: isOpen })}
            className={cn("flex h-8 w-full items-center gap-2.5 rounded-[8px] px-2 text-[14px] text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60")}
          >
            {GIcon && <GIcon className="size-4 shrink-0" />}
            <span className="flex-1 truncate text-left">{g}</span>
            <ChevronDown className={cn("size-3.5 transition-transform duration-200", !isOpen && "-rotate-90")} />
          </button>
        )}
        <div className={cn("grid transition-[grid-template-rows] duration-200", isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className={cn("flex flex-col gap-0.5 overflow-hidden", !collapsed && "ml-4 pl-1.5")}>
            {kids.map((k) => link(k, true))}
          </div>
        </div>
      </div>,
    );
  }

  return (
    <aside className={cn("sticky top-0 flex h-screen shrink-0 flex-col bg-sidebar transition-[width] duration-200", collapsed ? "w-[64px]" : "w-[264px]")}>
      <div className="flex h-12 items-center justify-between px-4">
        <Logo compact={collapsed} />
        {!collapsed && (
          <button type="button" onClick={() => setCollapsed(true)} aria-label="Recolher menu" className="rounded-[8px] p-1.5 text-subtle-foreground transition-colors hover:bg-secondary hover:text-foreground">
            <PanelLeftClose className="size-4" />
          </button>
        )}
      </div>
      {collapsed && (
        <button type="button" onClick={() => setCollapsed(false)} aria-label="Expandir menu" className="mx-auto mb-2 rounded-[8px] p-1.5 text-subtle-foreground hover:bg-secondary hover:text-foreground">
          <PanelLeftOpen className="size-4" />
        </button>
      )}
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 pb-4">{out}</nav>
    </aside>
  );
}
