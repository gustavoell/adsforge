"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { menuItems } from "@/lib/menu";
import { cn } from "@/lib/utils";

export function Sidebar({ isDono }: { isDono: boolean }) {
  const [collapsed, setCollapsed] = useState(false);
  const path = usePathname();
  const items = menuItems.filter((i) => isDono || !i.donoOnly);
  return (
    <aside className={cn("sticky top-0 flex h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width]", collapsed ? "w-16" : "w-64")}>
      <div className="flex h-14 items-center justify-between px-4">
        <Logo compact={collapsed} />
        {!collapsed && (
          <Button variant="ghost" size="icon" onClick={() => setCollapsed(true)} aria-label="Recolher menu" className="text-muted-foreground">
            <PanelLeftClose className="size-4" />
          </Button>
        )}
      </div>
      {collapsed && (
        <Button variant="ghost" size="icon" className="mx-auto" onClick={() => setCollapsed(false)} aria-label="Expandir menu">
          <PanelLeftOpen className="size-4" />
        </Button>
      )}
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-4">
        {items.map(({ label, href, icon: Icon, primary, section }, idx) => {
          const active = path.startsWith(href);
          const newSection = section && section !== items[idx - 1]?.section;
          return (
            <div key={href}>
              {newSection && !collapsed && (
                <p className="mt-5 mb-1.5 px-3 font-mono text-[10px] font-medium tracking-[0.14em] text-muted-foreground/70 uppercase">{section}</p>
              )}
              <Link
                href={href}
                title={label}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                  primary
                    ? "bg-brand mt-1 mb-3 justify-center text-white shadow-lg shadow-violet-600/20 hover:brightness-110"
                    : active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground ring-1 ring-primary/30"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground",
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
