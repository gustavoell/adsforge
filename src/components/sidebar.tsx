"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useEffect, useState } from "react";
import { ChevronDown, PanelLeft, X } from "lucide-react";
import { IconArrowRight, IconBuildingStore, IconChevronDown, IconCirclePlusFilled, IconCurrencyDollar } from "@/components/icons/tabler";
import { IconKey } from "@/components/icons/tabler-dashboard";
import { IconActivityHeartbeat, IconBrandWhatsapp, IconCalendarEvent } from "@/components/icons/tabler-moldura";
import { INDISPONIVEL, SeloIndisponivel } from "@/components/indisponivel";
import { Logo } from "@/components/logo";
import { Novidades } from "@/components/novidades";
import { MENU_GROUPS, menuItems, type MenuItem } from "@/lib/menu";
import { cn } from "@/lib/utils";

// Links rápidos do rodapé, só visuais: parceiros, programa de indicação e canais externos não se aplicam ao AdsForge
const CARTOES = [
  { titulo: "Contas de Agência", sub: "Parceiro externo", acao: "Conhecer parceiro", icon: IconBuildingStore, caixa: "bg-white/10", cor: "from-[#1c1c1c] to-[#0a0a0a] shadow-[0_4px_16px_rgba(0,0,0,0.45)]" },
  { titulo: "Indique e Ganhe", sub: "Programa de indicação", acao: "Abrir painel", icon: IconCurrencyDollar, caixa: "bg-white/20", cor: "from-[#f59e0b] to-[#d97706] shadow-[0_4px_16px_rgba(245,158,11,0.35)]" },
];
const LINHAS = [
  { label: "Agendar Onboarding", icon: IconCalendarEvent, cor: "text-primary" },
  { label: "Comunidade WhatsApp", icon: IconBrandWhatsapp, cor: "text-[#25d366]" },
];

// menu aberto/fechado, dividido entre o menu lateral e o topo (o botão vai para o topo quando o menu sai da tela)
const MenuCtx = createContext<[boolean, (v: boolean) => void]>([false, () => {}]);
// abaixo de 768px o menu vira gaveta por cima da tela (como na referência), aberta pelo botão do topo
const GavetaCtx = createContext<[boolean, (v: boolean) => void]>([false, () => {}]);
// como na referência: Ctrl/⌘+B abre e fecha, e o estado fica no navegador ("sidebar_state" = aberto)
export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const gaveta = useState(false);
  const [lido, setLido] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
    if (localStorage.getItem("sidebar_state") === "false") setCollapsed(true);
    setLido(true);
    const tecla = (e: KeyboardEvent) => { if (e.key.toLowerCase() === "b" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setCollapsed((c) => !c); } };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  useEffect(() => { if (lido) localStorage.setItem("sidebar_state", String(!collapsed)); }, [collapsed, lido]);
  return <MenuCtx value={[collapsed, setCollapsed]}><GavetaCtx value={gaveta}>{children}</GavetaCtx></MenuCtx>;
}

function Toggle({ className }: { className?: string }) {
  const [collapsed, setCollapsed] = use(MenuCtx);
  return (
    <button type="button" onClick={() => setCollapsed(!collapsed)} aria-label="Abrir ou fechar a barra lateral" className={cn("flex size-7 shrink-0 items-center justify-center rounded-[8px] text-muted-foreground outline-none transition-[color,box-shadow] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-[3px] focus-visible:ring-[#00a6e2]/50", className)}>
      <PanelLeft className="size-4" />
    </button>
  );
}

// no topo, antes do título: no celular sempre (abre a gaveta); no computador só com o menu fechado
export function SidebarToggle() {
  const [collapsed] = use(MenuCtx);
  const [, setGaveta] = use(GavetaCtx);
  return (
    <>
      <button type="button" onClick={() => setGaveta(true)} aria-label="Abrir menu" className="-ml-2 mr-1 flex size-11 shrink-0 items-center justify-center rounded-[8px] text-muted-foreground outline-none transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-[#00a6e2]/50 md:hidden"><PanelLeft className="size-4" /></button>
      {collapsed && <Toggle className="-ml-1 mr-2 hidden text-foreground hover:bg-accent hover:text-accent-foreground md:flex" />}
    </>
  );
}

// medidas do painel de referência (1440px): barra de 288px, itens de 32px com 4px entre eles,
// rótulo de seção de 32px com 24px acima, texto 14px; fechado, sai inteiro da tela (offcanvas)
export function Sidebar({ isDono }: { isDono: boolean }) {
  const [collapsed] = use(MenuCtx);
  const [gaveta, setGaveta] = use(GavetaCtx);
  // grupo aberto/fechado guardado no navegador ("menu-grupo-<nome>"), sobrevive ao F5
  const [closed, setClosedState] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const lidos = Object.fromEntries(Object.keys(MENU_GROUPS).flatMap((g) => { const v = localStorage.getItem(`menu-grupo-${g}`); return v === null ? [] : [[g, v === "fechado"]]; }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
    setClosedState(lidos);
  }, []);
  const setClosed = (g: string, v: boolean) => { setClosedState((c) => ({ ...c, [g]: v })); localStorage.setItem(`menu-grupo-${g}`, v ? "fechado" : "aberto"); };
  const path = usePathname();
  const [fechadoAqui, setFechadoAqui] = useState<Record<string, string>>({}); // grupo fechado pela pessoa numa tela dele: guarda qual tela
  const noAssistente = path.startsWith("/criar-campanha");
  // como na referência: no assistente o botão de criar some e "Campanhas" fica ativo
  const items = menuItems.filter((i) => !i.hidden && (isDono || !i.donoOnly) && !(i.primary && noAssistente));

  // badge: selo opcional à direita (ex.: "Beta" em Pixels), vem do menu.ts
  const link = ({ label, href, icon: Icon, primary, badge }: MenuItem & { badge?: string }, nested = false) => {
    const active = path.startsWith(href) || (href === "/campanhas" && noAssistente);
    const el = (
      <Link
        key={href} href={href} aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex shrink-0 items-center gap-2 overflow-hidden rounded-[8px] px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#00a6e2]",
          nested ? "h-7 -translate-x-px" : "h-8",
          primary
            ? "mb-1 bg-gradient-to-r from-primary via-primary to-[#ea5153] font-bold text-white hover:opacity-90 active:opacity-85"
            : active
              ? cn("bg-sidebar-accent", nested ? "text-primary" : "font-medium text-white")
              : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      >
        {/* barrinha do ativo: sempre no DOM, aparece com fade de 150 ms */}
        {!primary && !nested && <span aria-hidden className={cn("absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[#00a6e2] transition-opacity duration-150", active ? "opacity-100" : "opacity-0")} />}
        {primary ? <IconCirclePlusFilled className="size-4 shrink-0 text-white" /> : <Icon className="size-4 shrink-0" />}
        <span className="truncate">{label}</span>
        {badge && <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded bg-amber-900/30 px-1 text-[10px] leading-4 font-semibold text-amber-400">{badge}</span>}
      </Link>
    );
    // subitem ativo: barrinha azul 2×16 sobre a linha vertical do grupo
    return nested ? <div key={href} className="relative">{active && <span aria-hidden className="pointer-events-none absolute top-1/2 -left-2.5 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary" />}{el}</div> : el;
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
    // como na referência: numa tela do grupo ele sempre abre sozinho (fechar ali vale só para aquela tela e não é guardado);
    // fora dele vale o aberto/fechado guardado, que começa fechado
    const filhoAtivo = kids.some((k) => path.startsWith(k.href));
    const isOpen = filhoAtivo ? fechadoAqui[g] !== path : closed[g] === false;
    nodes.push(
      <div key={`g-${g}`} className={cn("rounded-[8px]", isOpen && "bg-sidebar-accent/40")}>
        <button
          type="button" aria-expanded={isOpen} onClick={() => (filhoAtivo ? setFechadoAqui((f) => ({ ...f, [g]: isOpen ? path : "" })) : setClosed(g, isOpen))}
          className={cn("relative flex h-8 w-full items-center gap-2 rounded-[8px] px-2 text-sm text-sidebar-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-[#00a6e2]", !isOpen && filhoAtivo && "bg-sidebar-accent font-medium")}
        >
          {!isOpen && filhoAtivo && <span aria-hidden className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[#00a6e2]" />}
          {GIcon && <GIcon className="size-4 shrink-0" />}
          <span className="flex-1 truncate text-left">{g}</span>
          <ChevronDown className={cn("size-4 transition-transform duration-200", !isOpen && "-rotate-90")} />
        </button>
        <div inert={!isOpen} className={cn("grid transition-[grid-template-rows] duration-200 ease-out", isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          {/* a linha e o espaço ficam dentro da parte que some, para não sobrar nada com o grupo fechado */}
          <div className="min-h-0 overflow-hidden">
            <div className="mx-3.5 flex translate-x-px flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5">
              {kids.map((k) => link(k, true))}
            </div>
          </div>
        </div>
      </div>,
    );
  }

  const corpo = (celular: boolean) => (
    <>
        <div className="mx-4 mt-4 mb-2 flex h-8 items-center justify-between">
          <Link href="/dashboard" className="flex h-8 flex-1 items-center gap-2.5 rounded-[8px] p-1.5 hover:bg-sidebar-accent">
            <Logo />
          </Link>
          {celular
            ? <button type="button" aria-label="Fechar menu" onClick={() => setGaveta(false)} className="flex size-8 shrink-0 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"><X className="size-4" /></button>
            : <Toggle />}
        </div>
        <nav className={cn("flex flex-1 flex-col overflow-y-auto px-2 pb-2", celular && "[&_a]:h-11")}>
          {blocks.map((b, n) => (
            <div key={b.section ?? `top-${n}`} className={cn("flex flex-col gap-1", b.section && (n === 1 ? "mt-4 px-2" : "mt-6 px-2"))}>
              {/* -mb-1: o título fica colado no 1º item, como na referência */}
              {b.section && <p className="-mb-1 flex h-8 items-center px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{b.section}</p>}
              {b.nodes}
            </div>
          ))}
          {/* Extensão de Slots: só visual, não abre o painel de pareamento */}
          <div className="mt-6 flex flex-col gap-1 px-2">
            <p className="-mb-1 flex h-8 items-center gap-2 px-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Extensão de Slots<SeloIndisponivel className="ml-auto" /></p>
            <button type="button" aria-disabled="true" title={INDISPONIVEL} className="flex h-8 w-full cursor-not-allowed items-center gap-2 rounded-[8px] px-2 py-1.5 text-sm text-sidebar-foreground opacity-60">
              <IconKey className="size-4 shrink-0" /><span className="flex-1 truncate text-left">Pareamento com Extensão</span><IconChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
          </div>
          <div className="mt-auto flex flex-col px-3 pt-6">
            <p className="mb-2 flex h-8 items-center gap-2 px-2 text-[11px] font-semibold tracking-wider text-muted-foreground/70 uppercase">Links Rápidos<SeloIndisponivel className="ml-auto" /></p>
            <div className="flex flex-col gap-2">
              {CARTOES.map((c) => (
                <div key={c.titulo} title={INDISPONIVEL} className="cursor-not-allowed">
                  <div aria-disabled="true" className={cn("flex w-full flex-col gap-2 rounded-xl bg-gradient-to-br px-3.5 py-3 text-left opacity-60", c.cor)}>
                    <div className="flex items-center gap-3">
                      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", c.caixa)}><c.icon className="size-5 text-white" /></span>
                      <div className="flex min-w-0 flex-col items-start leading-tight"><span className="text-[14px] font-extrabold text-white">{c.titulo}</span><span className="text-[11px] font-medium text-white/85">{c.sub}</span></div>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white/15 px-2.5 py-1.5"><span className="text-[11px] font-semibold text-white">{c.acao}</span><IconArrowRight className="size-3.5 text-white" /></div>
                  </div>
                </div>
              ))}
              <div className="flex flex-col gap-0.5 pt-1">
                {LINHAS.map((l) => (
                  <button key={l.label} type="button" aria-disabled="true" title={INDISPONIVEL} className="flex w-full cursor-not-allowed items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-muted-foreground/60">
                    <l.icon className={cn("size-4 shrink-0 opacity-60", l.cor)} /><span className="min-w-0 flex-1 truncate text-left">{l.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-3 px-3"><Novidades /></div>
          {/* Status do Serviço: sem o selo externo (nenhuma chamada de rede) */}
          <div title={INDISPONIVEL} aria-disabled="true" className="mt-5 cursor-not-allowed px-3 opacity-60">
            <div className="mb-1 flex items-center gap-2 text-xs text-foreground"><IconActivityHeartbeat className="size-3.5" /><span>Status do Serviço</span><SeloIndisponivel className="ml-auto py-0" /></div>
            <div className="flex h-[30px] items-center gap-2 rounded-md border border-border px-2 text-xs text-muted-foreground"><span className="size-2 rounded-full bg-muted-foreground/40" />{INDISPONIVEL}</div>
          </div>
        </nav>
    </>
  );

  return (
    <>
      <aside inert={collapsed} className={cn("sticky top-0 hidden h-screen shrink-0 overflow-hidden bg-sidebar transition-[width] duration-200 ease-linear md:block", collapsed ? "w-2" : "w-[288px]")}>
        <div className={cn("flex h-full w-[288px] flex-col transition-transform duration-200 ease-linear", collapsed && "-translate-x-full")}>{corpo(false)}</div>
      </aside>
      {/* celular: gaveta de 288px que entra da esquerda em 300 ms, fundo preto 50%; tocar num link ou fora fecha */}
      {gaveta && (
        <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-[55] md:hidden" onKeyDown={(e) => e.key === "Escape" && setGaveta(false)}>
          <div className="absolute inset-0 bg-black/50 animate-in fade-in-0 duration-150" onClick={() => setGaveta(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-sidebar animate-in slide-in-from-left duration-300 ease-in-out" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setGaveta(false); }}>{corpo(true)}</div>
        </div>
      )}
    </>
  );
}
