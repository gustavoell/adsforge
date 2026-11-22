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
    <aside className={cn("flex shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground transition-[width]", collapsed ? "w-14" : "w-60")}>
      <div className="flex h-14 items-center justify-between px-3">
        <Logo compact={collapsed} />
        {!collapsed && (
          <Button variant="ghost" size="icon" onClick={() => setCollapsed(true)} aria-label="Recolher menu">
            <PanelLeftClose className="size-4" />
          </Button>
        )}
      </div>
      {collapsed && (
        <Button variant="ghost" size="icon" className="mx-auto" onClick={() => setCollapsed(false)} aria-label="Expandir menu">
          <PanelLeftOpen className="size-4" />
        </Button>
      )}
      <nav className="flex flex-col gap-1 p-2">
        {items.map(({ label, href, icon: Icon, primary }) => {
          const active = path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              title={label}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium",
                primary
                  ? "mb-2 bg-primary text-primary-foreground hover:bg-primary/90"
                  : active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "hover:bg-sidebar-accent/60",
              )}
            >
              <Icon className="size-4 shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
