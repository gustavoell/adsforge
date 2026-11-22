"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Logo } from "@/components/logo";
import { menuItems } from "@/lib/menu";
import { cn } from "@/lib/utils";

export function Sidebar({ isDono }: { isDono: boolean }) {
  const [collapsed, setCollapsed] = useState(false);
  const path = usePathname();
  const items = menuItems.filter((i) => isDono || !i.donoOnly);
  return (
    <aside className={cn("sticky top-0 flex h-screen shrink-0 flex-col border-r border-border bg-sidebar transition-[width] duration-200", collapsed ? "w-[68px]" : "w-[272px]")}>
      <div className="flex h-14 items-center justify-between px-4">
        <Logo compact={collapsed} />
        <button
          type="button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
          className={cn("rounded-[8px] p-1.5 text-subtle-foreground transition-colors hover:bg-secondary hover:text-foreground", collapsed && "hidden")}
        >
          <PanelLeftClose className="size-4" />
        </button>
      </div>
      {collapsed && (
        <button type="button" onClick={() => setCollapsed(false)} aria-label="Expandir menu" className="mx-auto mb-2 rounded-[8px] p-1.5 text-subtle-foreground hover:bg-secondary hover:text-foreground">
          <PanelLeftOpen className="size-4" />
        </button>
      )}
      <nav className="flex flex-1 flex-col overflow-y-auto px-3 pb-4">
        {items.map(({ label, href, icon: Icon, primary, section }, idx) => {
          const active = path.startsWith(href);
          const newSection = section && section !== items[idx - 1]?.section;
          return (
            <div key={href} className="flex flex-col gap-0.5">
              {newSection && !collapsed && (
                <p className="rounded-[8px] px-3 pt-3.5 pb-1.5 font-mono text-[10px] font-medium tracking-[0.12em] text-subtle-foreground uppercase">{section}</p>
              )}
              <Link
                href={href}
                title={label}
                className={cn(
                  "flex h-[38px] items-center gap-[11px] rounded-[9px] px-3 text-[14px] transition-colors duration-150",
                  primary
                    ? "bg-brand mt-1 mb-3 h-10 justify-center rounded-[10px] font-semibold text-white shadow-md shadow-violet-600/20 hover:brightness-110"
                    : active
                      ? "bg-primary/14 font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
                  collapsed && "justify-center px-0",
                )}
              >
                <Icon className={cn("size-4 shrink-0", active && !primary && "text-primary")} />
                {!collapsed && <span className="truncate">{label}</span>}
              </Link>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
