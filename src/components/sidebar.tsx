"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, CirclePlus, GraduationCap, PanelLeftClose, PanelLeftOpen, PlayCircle, Users } from "lucide-react";
import { Logo } from "@/components/logo";
import { MENU_GROUPS, menuItems, type MenuItem } from "@/lib/menu";
import { cn } from "@/lib/utils";

// medidas do painel de referência (1440px): barra de 288px, itens de 32px com 4px entre eles,
// rótulo de seção de 32px com 24px acima, texto 14px
export function Sidebar({ isDono }: { isDono: boolean }) {
  const [collapsed, setCollapsed] = useState(false);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const path = usePathname();
  const items = menuItems.filter((i) => !i.hidden && (isDono || !i.donoOnly));

  const link = ({ label, href, icon: Icon, primary }: MenuItem, nested = false) => {
    const active = path.startsWith(href);
    return (
      <Link
        key={href} href={href} title={label}
        className={cn(
          "relative flex h-8 items-center gap-2 rounded-[8px] px-2 text-[14px] transition-colors duration-150",
          primary
            ? "bg-brand mb-1 font-normal text-white shadow-md shadow-rose-600/15 hover:brightness-110"
            : active
              ? cn("bg-sidebar-accent", nested ? "text-primary" : "font-medium text-white")
              : "text-sidebar-foreground hover:bg-sidebar-accent/60",
          collapsed && "justify-center px-0",
        )}
      >
        {active && !primary && <span aria-hidden className={cn("absolute top-1.5 bottom-1.5 w-[3px] rounded-r bg-primary", nested ? "-left-[7px]" : "-left-2")} />}
        {primary ? <CirclePlus className="size-4 shrink-0" /> : <Icon className="size-4 shrink-0" />}
        {!collapsed && <span className="truncate">{label}</span>}
      </Link>
    );
  };

  // agrupa por seção: cada seção é um bloco recuado 8px, como na referência
  const blocks: { section?: string; nodes: React.ReactNode[] }[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!blocks.length || it.section !== blocks[blocks.length - 1].section) blocks.push({ section: it.section, nodes: [] });
    const nodes = blocks[blocks.length - 1].nodes;
    if (!it.group) { nodes.push(link(it)); continue; }
    const g = it.group;
    const kids: MenuItem[] = [];
    while (i < items.length && items[i].group === g) kids.push(items[i++]);
    i--;
    const GIcon = MENU_GROUPS[g];
    // como na referência: o grupo começa fechado e só abre sozinho quando uma tela dele está aberta
    const isOpen = collapsed || (closed[g] === undefined ? kids.some((k) => path.startsWith(k.href)) : !closed[g]);
    nodes.push(
      <div key={`g-${g}`}>
        {!collapsed && (
          <button
            type="button" aria-expanded={isOpen} onClick={() => setClosed({ ...closed, [g]: isOpen })}
            className="flex h-8 w-full items-center gap-2 rounded-[8px] px-2 text-[14px] text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60"
          >
            {GIcon && <GIcon className="size-4 shrink-0" />}
            <span className="flex-1 truncate text-left">{g}</span>
            <ChevronDown className={cn("size-4 transition-transform duration-200", !isOpen && "-rotate-90")} />
          </button>
        )}
        <div className={cn("grid transition-[grid-template-rows] duration-200", isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className={cn("flex flex-col gap-1 overflow-hidden", !collapsed && "mt-1 ml-4 pl-1.5")}>
            {kids.map((k) => link(k, true))}
          </div>
        </div>
      </div>,
    );
  }

  return (
    <aside className={cn("sticky top-0 flex h-screen shrink-0 flex-col bg-sidebar transition-[width] duration-200", collapsed ? "w-[64px]" : "w-[288px]")}>
      <div className="mx-4 mt-4 mb-2 flex h-8 items-center justify-between">
        <Logo compact={collapsed} />
        {!collapsed && (
          <button type="button" onClick={() => setCollapsed(true)} aria-label="Recolher menu" className="flex size-7 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
            <PanelLeftClose className="size-4" />
          </button>
        )}
      </div>
      {collapsed && (
        <button type="button" onClick={() => setCollapsed(false)} aria-label="Expandir menu" className="mx-auto mb-2 rounded-[8px] p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
          <PanelLeftOpen className="size-4" />
        </button>
      )}
      <nav className="flex flex-1 flex-col overflow-y-auto px-2 pb-4">
        {blocks.map((b, n) => (
          <div key={b.section ?? `top-${n}`} className={cn("flex flex-col gap-1", b.section && !collapsed && (n === 1 ? "mt-4 px-2" : "mt-6 px-2"))}>
            {b.section && !collapsed && <p className="flex h-8 items-center px-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{b.section}</p>}
            {b.nodes}
          </div>
        ))}

        {!collapsed && (
          <div className="mt-6 space-y-3 px-3">
            <p className="flex h-8 items-center px-1 text-[11px] font-semibold tracking-wide text-muted-foreground/70 uppercase">Links rápidos</p>
            <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-lg bg-white/10"><GraduationCap className="size-5" /></span>
                <div><p className="text-[14px] leading-tight font-extrabold">Visão geral em vídeo</p><p className="text-[11px] text-muted-foreground">Comece por aqui</p></div>
              </div>
              <Link href="/tutoriais/visao-geral" className="mt-3 flex h-7 items-center justify-between rounded-[10px] bg-white/15 px-2.5 text-[11px] font-semibold transition-colors hover:bg-white/25">Assistir agora <PlayCircle className="size-3.5" /></Link>
            </div>
            <div className="rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 p-3.5 text-white">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-lg bg-white/20"><Users className="size-5" /></span>
                <div><p className="text-[14px] leading-tight font-extrabold">Convide a equipe</p><p className="text-[11px] text-white/85">Cada um com o seu acesso</p></div>
              </div>
              <Link href={isDono ? "/configuracoes?aba=equipe" : "/ajuda"} className="mt-3 flex h-7 items-center justify-between rounded-[10px] bg-white/15 px-2.5 text-[11px] font-semibold transition-colors hover:bg-white/25">{isDono ? "Abrir equipe" : "Saiba mais"} <span aria-hidden>→</span></Link>
            </div>
          </div>
        )}
      </nav>
    </aside>
  );
}
