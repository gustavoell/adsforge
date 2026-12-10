"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, use, useEffect, useState } from "react";
import { ChevronDown, PanelLeft, X } from "lucide-react";
import { IconBuildingStore, IconCirclePlusFilled, IconDashboard, IconFolder, IconLoader2, IconMenu2 } from "@/components/icons/tabler";
import { IconActivityHeartbeat } from "@/components/icons/tabler-moldura";
import { Logo } from "@/components/logo";
import { Novidades } from "@/components/novidades";
import { MENU_GROUPS, menuItems, type MenuItem } from "@/lib/menu";
import { cn } from "@/lib/utils";

const COR_STATUS = { ok: "bg-success", parcial: "bg-warning", fora: "bg-destructive" } as const;
const foco = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Status do Serviço: banco e Graph API da Meta, pela rota /api/status (checada no servidor uma vez por minuto)
function StatusServico() {
  const [st, setSt] = useState<{ nivel: keyof typeof COR_STATUS; texto: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    const ler = () => fetch("/api/status").then((r) => (r.ok ? r.json() : Promise.reject(new Error()))).catch(() => ({ nivel: "fora", texto: "Não foi possível verificar" })).then((s) => vivo && setSt(s));
    void ler();
    const t = setInterval(ler, 5 * 60_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  return (
    <div role="status" className="flex h-9 items-center gap-2 rounded-md border border-sidebar-border bg-card px-3 text-xs text-muted-foreground">
      <IconActivityHeartbeat className="size-3.5 shrink-0" />
      <span className={cn("size-2 shrink-0 rounded-full", st ? COR_STATUS[st.nivel] : "animate-pulse bg-muted-foreground/40")} />
      <span className="truncate">{st?.texto ?? "Verificando o serviço..."}</span>
    </div>
  );
}

// menu recolhido no desktop (vira trilho de ícones) e gaveta do celular
const MenuCtx = createContext<[boolean, (v: boolean) => void]>([false, () => {}]);
const GavetaCtx = createContext<[boolean, (v: boolean) => void]>([false, () => {}]);
// Ctrl/⌘+B recolhe e expande; o estado fica no navegador ("sidebar_state" = aberto)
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

// no topo, antes do título: o selo da marca no celular (a navegação fica na barra inferior)
export function SidebarToggle() {
  return (
    <Link href="/dashboard" aria-label="AdsForge: ir para o Dashboard" className={cn("-ml-1 mr-1 flex size-10 shrink-0 items-center justify-center rounded-lg md:hidden", foco)}>
      <Logo compact />
    </Link>
  );
}

function useItens(isDono: boolean) {
  const path = usePathname();
  const noAssistente = path.startsWith("/criar-campanha");
  // no assistente o botão de criar some e "Campanhas" fica ativo
  const items = menuItems.filter((i) => !i.hidden && (isDono || !i.donoOnly) && !(i.primary && noAssistente));
  const ativo = (href: string) => path.startsWith(href) || (href === "/campanhas" && noAssistente);
  return { path, items, ativo };
}

function BotaoCriar({ compacto }: { compacto?: boolean }) {
  return (
    <Link
      href="/criar-campanha" aria-label={compacto ? "Criar nova campanha" : undefined}
      className={cn(
        "bg-brand flex shrink-0 items-center rounded-[10px] text-sm font-semibold text-white shadow-[0_4px_14px_-4px] shadow-violet-500/40 transition-[filter,box-shadow] hover:brightness-110 active:brightness-95",
        foco, "focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
        compacto ? "size-11 justify-center" : "h-10 gap-2.5 px-3",
      )}
    >
      <IconCirclePlusFilled className="size-[18px] shrink-0" />{!compacto && "Criar campanha"}
    </Link>
  );
}

// menu expandido (≥1280px e gaveta do celular): 256px, itens de 36px, ativo com fundo primary-soft e ícone azul
function MenuCompleto({ isDono, celular, onFechar }: { isDono: boolean; celular?: boolean; onFechar?: () => void }) {
  const [, setCollapsed] = use(MenuCtx);
  const { path, items, ativo } = useItens(isDono);
  // grupo aberto/fechado guardado no navegador ("menu-grupo-<nome>"), sobrevive ao F5
  const [closed, setClosedState] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const lidos = Object.fromEntries(Object.keys(MENU_GROUPS).flatMap((g) => { const v = localStorage.getItem(`menu-grupo-${g}`); return v === null ? [] : [[g, v === "fechado"]]; }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
    setClosedState(lidos);
  }, []);
  const setClosed = (g: string, v: boolean) => { setClosedState((c) => ({ ...c, [g]: v })); localStorage.setItem(`menu-grupo-${g}`, v ? "fechado" : "aberto"); };
  const [fechadoAqui, setFechadoAqui] = useState<Record<string, string>>({}); // grupo fechado pela pessoa numa tela dele: guarda qual tela

  const altura = celular ? "h-11" : "h-9";
  const link = ({ label, href, icon: Icon, badge }: MenuItem, nested = false) => {
    const on = ativo(href);
    return (
      <Link
        key={href} href={href} aria-current={on ? "page" : undefined}
        className={cn(
          "flex shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors", foco,
          nested ? (celular ? "h-10" : "h-8") : altura,
          on ? "bg-primary-soft font-medium text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      >
        <Icon className={cn("size-[18px] shrink-0", on && "text-link")} />
        <span className="truncate">{label}</span>
        {badge && <span className="ml-auto rounded bg-warning-soft px-1.5 text-[10px] leading-5 font-semibold text-warning">{badge}</span>}
      </Link>
    );
  };

  // agrupa por seção; "Aprendizado" vai para o rodapé do menu
  const blocks: { section?: string; nodes: React.ReactNode[] }[] = [];
  const rodape: React.ReactNode[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.primary) continue;
    if (it.section === "Aprendizado") { rodape.push(link(it)); continue; }
    if (!blocks.length || it.section !== blocks[blocks.length - 1].section) blocks.push({ section: it.section, nodes: [] });
    const nodes = blocks[blocks.length - 1].nodes;
    if (!it.group) { nodes.push(link(it)); continue; }
    const g = it.group;
    const kids: MenuItem[] = [];
    while (i < items.length && items[i].group === g) kids.push(items[i++]);
    i--;
    const GIcon = MENU_GROUPS[g];
    // numa tela do grupo ele abre sozinho (fechar ali vale só para aquela tela); fora dele vale o guardado, que começa fechado
    const filhoAtivo = kids.some((k) => path.startsWith(k.href));
    const isOpen = filhoAtivo ? fechadoAqui[g] !== path : closed[g] === false;
    nodes.push(
      <div key={`g-${g}`}>
        <button
          type="button" aria-expanded={isOpen} onClick={() => (filhoAtivo ? setFechadoAqui((f) => ({ ...f, [g]: isOpen ? path : "" })) : setClosed(g, isOpen))}
          className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors", foco, altura, !isOpen && filhoAtivo ? "bg-primary-soft font-medium text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground")}
        >
          {GIcon && <GIcon className={cn("size-[18px] shrink-0", !isOpen && filhoAtivo && "text-link")} />}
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
        <Link href="/dashboard" className={cn("rounded-md p-1 -m-1", foco)}><Logo /></Link>
        {celular
          ? <button type="button" aria-label="Fechar menu" onClick={onFechar} className={cn("flex size-10 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground", foco)}><X className="size-5" /></button>
          : <button type="button" onClick={() => setCollapsed(true)} aria-label="Recolher o menu (Ctrl+B)" title="Recolher o menu (Ctrl+B)" className={cn("flex size-8 items-center justify-center rounded-md text-subtle-foreground hover:bg-sidebar-accent hover:text-foreground", foco)}><PanelLeft className="size-4" /></button>}
      </div>
      <div className="px-3 pb-3">{!path.startsWith("/criar-campanha") && <BotaoCriar />}</div>
      <nav aria-label="Menu principal" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3">
        {blocks.map((b, n) => (
          <div key={b.section ?? `top-${n}`} className="flex flex-col gap-0.5">
            {b.section && <p className="mt-5 mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-subtle-foreground uppercase">{b.section}</p>}
            {b.nodes}
          </div>
        ))}
        <div className="mt-auto flex flex-col gap-0.5 pt-6">{rodape}</div>
        <div className="mt-3"><Novidades /></div>
        <div className="mt-3"><StatusServico /></div>
      </nav>
    </div>
  );
}

// trilho de ícones (768–1279px, ou recolhido no desktop): 72px, ícone de 20px com rótulo curto embaixo
function Trilho({ isDono }: { isDono: boolean }) {
  const [collapsed, setCollapsed] = use(MenuCtx);
  const { path, items, ativo } = useItens(isDono);
  const visiveis = items.filter((i) => !i.primary);
  return (
    <div className="flex h-full w-[72px] flex-col items-center">
      <Link href="/dashboard" aria-label="AdsForge: ir para o Dashboard" className={cn("mt-3 flex size-12 items-center justify-center rounded-lg", foco)}><Logo compact /></Link>
      {!path.startsWith("/criar-campanha") && <div className="mt-2 mb-1"><BotaoCriar compacto /></div>}
      <nav aria-label="Menu principal" className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto px-2 py-2">
        {visiveis.map(({ label, curto, href, icon: Icon, section }, n) => {
          const on = ativo(href);
          const quebra = section === "Aprendizado" && visiveis[n - 1]?.section !== "Aprendizado";
          return (
            <Link
              key={href} href={href} aria-current={on ? "page" : undefined} title={label}
              className={cn("flex w-14 shrink-0 flex-col items-center gap-1 rounded-md py-1.5 text-[10px] leading-3 transition-colors", foco, quebra && "mt-auto",
                on ? "bg-primary-soft font-medium text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground")}
            >
              <Icon className={cn("size-5", on && "text-link")} />
              <span className="w-full truncate text-center">{curto ?? label}</span>
            </Link>
          );
        })}
        {/* no desktop recolhido, um botão volta a expandir; entre 768 e 1279px não cabe o menu inteiro */}
        {collapsed && (
          <button type="button" onClick={() => setCollapsed(false)} aria-label="Expandir o menu (Ctrl+B)" title="Expandir o menu (Ctrl+B)" className={cn("mt-2 hidden size-10 shrink-0 items-center justify-center rounded-md text-subtle-foreground hover:bg-sidebar-accent hover:text-foreground xl:flex", foco)}>
            <PanelLeft className="size-4" />
          </button>
        )}
      </nav>
    </div>
  );
}

// celular (<768px): gaveta de 256px que entra da esquerda; tocar num link ou fora fecha
function Gaveta({ isDono }: { isDono: boolean }) {
  const [gaveta, setGaveta] = use(GavetaCtx);
  const path = usePathname();
  useEffect(() => { setGaveta(false); }, [path, setGaveta]);
  if (!gaveta) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-[55] md:hidden" onKeyDown={(e) => e.key === "Escape" && setGaveta(false)}>
      <div className="absolute inset-0 bg-black/50 animate-in fade-in-0 duration-150" onClick={() => setGaveta(false)} />
      <div className="absolute inset-y-0 left-0 bg-sidebar pb-[env(safe-area-inset-bottom)] shadow-xl animate-in slide-in-from-left duration-300 ease-out" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setGaveta(false); }}>
        <MenuCompleto isDono={isDono} celular onFechar={() => setGaveta(false)} />
      </div>
    </div>
  );
}

export function Sidebar({ isDono }: { isDono: boolean }) {
  const [collapsed] = use(MenuCtx);
  return (
    <>
      {/* trilho: 768–1279px sempre; no desktop só quando recolhido */}
      <aside className={cn("sticky top-0 hidden h-svh shrink-0 bg-sidebar md:block", !collapsed && "xl:hidden")}><Trilho isDono={isDono} /></aside>
      <aside className={cn("sticky top-0 hidden h-svh shrink-0 bg-sidebar", !collapsed && "xl:block")}><MenuCompleto isDono={isDono} /></aside>
      <Gaveta isDono={isDono} />
    </>
  );
}

// barra inferior do celular (<768px): as telas de acompanhamento + Menu (abre a gaveta com o resto)
const ABAS = [
  { label: "Início", href: "/dashboard", icon: IconDashboard },
  { label: "Fila", href: "/fila", icon: IconLoader2 },
  { label: "Campanhas", href: "/campanhas", icon: IconFolder },
  { label: "Contas", href: "/contas", icon: IconBuildingStore },
];
export function BarraInferior() {
  const path = usePathname();
  const [gaveta, setGaveta] = use(GavetaCtx);
  // no assistente a barra dá lugar aos botões Voltar/Continuar do próprio passo
  if (path.startsWith("/criar-campanha")) return null;
  const aba = (on: boolean) => cn("flex min-w-0 flex-1 flex-col items-center gap-1 pt-1.5 pb-1 text-[11px] font-medium", foco, on ? "text-foreground" : "text-muted-foreground");
  const pilula = (on: boolean) => cn("flex h-7 w-14 items-center justify-center rounded-full transition-colors", on && "bg-primary-soft text-link");
  return (
    <nav aria-label="Navegação principal" className="fixed inset-x-0 bottom-0 z-50 flex border-t border-sidebar-border bg-sidebar/95 px-1 pb-[max(env(safe-area-inset-bottom),6px)] backdrop-blur md:hidden">
      {ABAS.map(({ label, href, icon: Icon }) => {
        const on = !gaveta && path.startsWith(href);
        return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={aba(on)}><span className={pilula(on)}><Icon className="size-5" /></span>{label}</Link>;
      })}
      <button type="button" onClick={() => setGaveta(true)} aria-expanded={gaveta} className={aba(gaveta)}><span className={pilula(gaveta)}><IconMenu2 className="size-5" /></span>Menu</button>
    </nav>
  );
}
