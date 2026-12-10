"use client";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronRight, X } from "lucide-react";
import type { ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Facebook } from "@/components/app/facebook-icon";
import { Modal } from "@/components/app/modal";
import { Tip } from "@/components/tip";
import {
  IconAlertTriangle, IconBell, IconBellOff, IconChartPie, IconCheck, IconCreditCard, IconDeviceDesktop, IconHeadsetChat, IconLanguage, IconLogout, IconMoon,
  IconSun, IconUserCircle, IconUsers,
} from "@/components/icons/tabler";
import { IconPlugConnected } from "@/components/icons/tabler-help";
import { IconShieldCheck } from "@/components/icons/tabler-connections";
import { UNAVAILABLE } from "@/components/unavailable";
import { monthlyHistory } from "@/app/(app)/configuracoes/pagamento/history";
import { relativeTime } from "@/lib/queue";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

type IconComponent = ComponentType<{ className?: string }>;

export type Notice = { id: string; title: string; text: string; ok: boolean; at: string };

// top menus as in the reference: #141827 background (bg-card), 150 ms enter and exit with fade + 95% zoom
const anim = "origin-[var(--transform-origin)] outline-none transition-[opacity,scale,translate] duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0";

// reference bell: 384px panel, 4px below, items in a [circle | text | time] grid; focus goes to the 1st item.
// Unread (ids stored in the browser under "notif-lidas"): red badge on the bell and blue stripe on the item; opening the item marks it as read
export function NotificationsBell({ items }: { items: Notice[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<ReadonlySet<string> | null>(null); // null until the browser is read (no badge in the server HTML)
  const [openNotice, setOpenNotice] = useState<Notice | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
    try { setReadIds(new Set(JSON.parse(localStorage.getItem("notif-lidas") ?? "[]") as string[])); } catch { setReadIds(new Set()); }
  }, []);
  const markRead = (ids: string[]) => setReadIds((l) => { const n = new Set([...(l ?? []), ...ids]); localStorage.setItem("notif-lidas", JSON.stringify([...n].slice(-200))); return n; });
  const unread = readIds ? items.filter((n) => !readIds.has(n.id)) : [];
  const rowClass = "outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40";
  return (
    <>
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={unread.length ? `Notificações, ${unread.length} ${unread.length === 1 ? "não lida" : "não lidas"}` : "Notificações"} className="relative flex size-9 items-center justify-center rounded-[8px] text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[popup-open]:bg-accent">
        <IconBell className="size-5" />
        {unread.length > 0 && <span aria-hidden className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-background bg-destructive px-1 text-[11px] font-bold text-white">{unread.length > 9 ? "9+" : unread.length}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={4} className="z-50">
          <Popover.Popup className={cn("w-96 rounded-[8px] border border-border bg-card text-card-foreground shadow-md data-[starting-style]:-translate-y-2", anim)}>
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
              <Popover.Title className="text-sm font-semibold">Notificações</Popover.Title>
              {unread.length > 0 && <button type="button" onClick={() => markRead(unread.map((n) => n.id))} className="text-xs text-primary hover:underline">Marcar todas como lidas</button>}
            </div>
            <ul className="max-h-[420px] divide-y divide-border overflow-y-auto">
              {items.map((n) => {
                const Icon = n.ok ? Check : X;
                return (
                  <li key={n.id}>
                    <button type="button" onClick={() => { setOpen(false); markRead([n.id]); setOpenNotice(n); }} className={cn("grid w-full grid-cols-[32px_1fr_auto] items-start gap-3 px-4 py-3 text-left", rowClass, readIds && !readIds.has(n.id) && "border-l-2 border-primary bg-primary/5")}>
                      <span className={cn("flex size-8 items-center justify-center rounded-full", n.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}><Icon className="size-3.5" /></span>
                      <span className="min-w-0">
                        <span className="block text-sm leading-tight font-semibold">{n.title}</span>
                        {n.text && <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted-foreground">{n.text}</span>}
                      </span>
                      {/* like the reference bell (formatDistanceToNow, the same as the Queue card): "há 15 minutos", "há cerca de 3 horas" */}
                      <span className="pt-0.5 text-[11px] whitespace-nowrap text-muted-foreground/70">{relativeTime(n.at)}</span>
                    </button>
                  </li>
                );
              })}
              {!items.length && <li className="flex flex-col items-center gap-2 px-4 py-8"><IconBellOff className="size-8 text-muted-foreground/40" /><p className="text-sm text-muted-foreground">Sua caixa está em dia</p></li>}
            </ul>
            <Link href="/historico" onClick={() => setOpen(false)} className="block border-t border-border px-4 py-3 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground">Ver histórico</Link>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
    {/* the item opens in a dialog, without taking the user off the current screen */}
    <Modal bare open={!!openNotice} onClose={() => setOpenNotice(null)} className="max-w-[56rem]" cancelLabel="Fechar" finishLabel="Ver histórico" onFinish={() => { setOpenNotice(null); router.push("/historico"); }}
      title={openNotice && <><span className={cn("flex size-9 items-center justify-center rounded-full", openNotice.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>{openNotice.ok ? <Check className="size-4" /> : <X className="size-4" />}</span>{openNotice.title}</>}>
      {openNotice && (
        <div className="space-y-2 text-sm">
          <span className="inline-block rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold uppercase text-muted-foreground">Atividade</span>
          {openNotice.text && <p>{openNotice.text}</p>}
          <p className="text-muted-foreground">{new Date(openNotice.at).toLocaleString("pt-BR")}</p>
        </div>
      )}
    </Modal>
    </>
  );
}

// reference green "Contato" button: opens the corner support panel (help-bubble.tsx), without leaving the screen
export function HelpPill() {
  return (
    <button type="button" aria-label="Contato: abrir o chat de atendimento" onClick={() => window.dispatchEvent(new Event("ajuda:abrir"))} className="relative flex h-[26px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#25d366]/70 bg-[#25d366]/10 px-2.5 py-1 text-xs font-medium text-[#0f7a3d] outline-none transition-colors before:absolute before:inset-x-0 before:-inset-y-[11px] before:content-[''] hover:bg-[#25d366]/15 focus-visible:ring-2 focus-visible:ring-[#0f7a3d] focus-visible:ring-offset-1 dark:border-[#25d366]/60 dark:bg-[#25d366]/15 dark:text-[#25d366] dark:hover:bg-[#25d366]/25 dark:focus-visible:ring-[#25d366]">
      <IconHeadsetChat className="-my-px size-4" /><span className="hidden sm:inline">Contato</span>
    </button>
  );
}

// reference red badge when a profile has an expired token; here it goes straight to Perfis Facebook to reconnect
export function ExpiredTokens({ n }: { n: number }) {
  const text = n === 1 ? "1 token expirado" : `${n} tokens expirados`;
  return (
    <Link href="/conexoes" aria-label={`${text}: reconectar em Perfis Facebook`} className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-destructive-soft px-2.5 text-xs font-medium text-destructive outline-none transition-colors animate-in fade-in duration-300 hover:bg-destructive/20 focus-visible:ring-2 focus-visible:ring-ring">
      <IconAlertTriangle className="size-3.5 shrink-0" /><span className="sm:hidden">{n}</span><span className="hidden sm:inline">{text}</span>
    </Link>
  );
}

// actual monthly usage: ads created by AdsForge since day 1 (São Paulo), using the same count as Histórico de Uso; null until it arrives
function useMonthlyUsage() {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    void createClient().rpc("created_per_day", { p_days: 31 }).eq("level", "ad")
      .then(({ data, error }) => { if (alive && !error) setN(monthlyHistory((data ?? []) as { day: string; level: string; n: number }[]).at(-1)!.n); });
    return () => { alive = false; };
  }, []);
  return n;
}
const formatAds = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR")} ${n === 1 ? "anúncio" : "anúncios"}`);

// reference plan pill: AdsForge has no plan or limit, so it shows the monthly usage and leads to Histórico de Uso
export function UsagePill() {
  const n = useMonthlyUsage();
  return (
    <Tip side="bottom" text={<div className="space-y-0.5"><p>{formatAds(n)} criados este mês</p><p className="text-muted-foreground">Sem limite de plano · ver Histórico de Uso</p></div>}>
      <Link href="/configuracoes/pagamento" aria-label={`Uso do mês: ${formatAds(n)} criados`} className="flex h-[27px] items-center gap-2 rounded-[10px] border border-border bg-muted/40 px-2.5 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary">
        <IconChartPie className="size-3.5 shrink-0 text-primary" />
        <span className="hidden flex-col items-center gap-0.5 sm:flex">
          <span className="text-[11px] leading-none font-semibold tabular-nums">{n === null ? "—" : n.toLocaleString("pt-BR")}</span>
          <span className="text-center text-[9px] leading-none text-muted-foreground">Anúncios no mês</span>
        </span>
      </Link>
    </Tip>
  );
}

// "Uso do plano" item in the user menu: mounts when the menu opens, so it reads the number right then
function UsageMenuItem() {
  const n = useMonthlyUsage();
  return (
    <Menu.LinkItem closeOnClick render={<Link href="/configuracoes/pagamento" />} className="flex cursor-pointer items-center justify-between rounded-[6px] px-3 py-2.5 outline-none data-[highlighted]:bg-accent">
      <div className="flex min-w-0 items-center gap-2">
        <IconChartPie className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0"><span className="block text-sm text-foreground">Uso do mês</span><span className="block text-[11px] text-muted-foreground">{formatAds(n)} criados · sem limite</span></div>
      </div>
      <div className="relative ml-2 size-10 shrink-0">
        <svg viewBox="0 0 36 36" className="size-10 -rotate-90" aria-hidden><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="2.5" className={n ? "text-primary" : "text-muted/20"} /></svg>
        <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums">{n === null ? "—" : n > 999 ? `${Math.floor(n / 1000)}k` : n}</span>
      </div>
    </Menu.LinkItem>
  );
}

const ROLE_LABEL: Record<string, string> = { dono: "Dono", gestor: "Gestor", visualizador: "Visualizador" };

type Theme = "claro" | "escuro" | "sistema";
const THEMES: { v: Theme; label: string; icon: IconComponent }[] = [
  { v: "claro", label: "Claro", icon: IconSun }, { v: "escuro", label: "Escuro", icon: IconMoon }, { v: "sistema", label: "Sistema", icon: IconDeviceDesktop },
];

// reference user menu measurements: 32px items, radius 6, 16px icon 16px from the text, edge-to-edge dividers
const item = "flex h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm leading-5 outline-none select-none data-[highlighted]:bg-accent data-[popup-open]:bg-accent";
const iconClass = "mr-2 size-4 shrink-0 text-muted-foreground";
const sep = "-mx-1 my-1 h-px bg-border";
// submenus open to the left, with the top aligned to the item, sliding in from the right
const subPopup = cn("min-w-32 rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-lg data-[starting-style]:translate-x-2", anim);

// hand-drawn 16px flag (flag emoji doesn't render on Windows)
const BrazilFlag = () => (
  <svg viewBox="0 0 20 14" aria-hidden className="mr-2 h-3 w-4 shrink-0 rounded-[2px]">
    <rect width="20" height="14" fill="#009c3b" /><path d="M10 1.5 18.5 7 10 12.5 1.5 7z" fill="#ffdf00" /><circle cx="10" cy="7" r="3" fill="#002776" />
  </svg>
);

function Submenu({ label, icon: Icon, children }: { label: string; icon: IconComponent; children: React.ReactNode }) {
  return (
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger className={item}><Icon className={iconClass} />{label}<ChevronRight className="ml-auto size-4 text-muted-foreground" /></Menu.SubmenuTrigger>
      <Menu.Portal>
        <Menu.Positioner side="left" align="start" sideOffset={0} className="z-50 outline-none">
          <Menu.Popup className={subPopup}>{children}</Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.SubmenuRoot>
  );
}

export function UserMenu({ name, email, role }: { name: string; email: string; role: string }) {
  const initials = (name || "?").split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  // only shows with the menu open (in the browser), so reading localStorage here doesn't change the server HTML
  const [theme, setTheme] = useState<Theme>(() => { try { return (localStorage.getItem("tema") as Theme | null) ?? "escuro"; } catch { return "escuro"; } });
  const [isDark, setIsDark] = useState(true); // resolved theme (with "Sistema", the device's)
  // as in the reference: the ✓ goes to the resolved theme and, with "Sistema", a device change applies immediately
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => { const d = theme === "escuro" || (theme === "sistema" && mq.matches); document.documentElement.classList.toggle("dark", d); setIsDark(d); };
    apply();
    if (theme !== "sistema") return;
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
  async function signOut() {
    await createClient().auth.signOut();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload on logout to clear client state and the session cache
    window.location.href = "/login";
  }
  function applyTheme(t: Theme) {
    localStorage.setItem("tema", t);
    setTheme(t);
  }
  const resolved: Theme = isDark ? "escuro" : "claro";
  // off: opens a visual-only (unavailable) screen, hence the tooltip
  const link = (href: string, Icon: IconComponent, label: string, off?: boolean) => (
    <Menu.LinkItem closeOnClick render={<Link href={href} />} title={off ? UNAVAILABLE : undefined} className={item}><Icon className={iconClass} />{label}</Menu.LinkItem>
  );
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="Menu do usuário" className="flex size-9 cursor-pointer items-center justify-center rounded-full border-2 border-primary/20 outline-none transition-colors duration-150 hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[popup-open]:border-primary/50">
        <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">{initials}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={8} className="z-50 outline-none">
          <Menu.Popup className={cn("w-64 rounded-[14px] border border-border bg-card p-1 text-card-foreground shadow-md data-[starting-style]:-translate-y-2", anim)}>
            <div className="flex items-center gap-3 p-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">{initials}</span>
              <div className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="break-words text-sm font-semibold">{name}</span>
                <span className="break-words text-xs text-muted-foreground">{email}</span>
                <span className="mt-1 inline-flex w-fit items-center rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">{ROLE_LABEL[role] ?? role}</span>
              </div>
            </div>
            <Menu.Separator className={sep} />
            <Submenu label="Idioma" icon={IconLanguage}>
              <Menu.Item className={cn(item, "font-semibold")}><BrazilFlag />Português (BR)<IconCheck className="ml-auto size-3.5 text-primary" /></Menu.Item>
            </Submenu>
            <Submenu label="Tema" icon={isDark ? IconMoon : IconSun}>
              {THEMES.map(({ v, label, icon: Icon }) => (
                <Menu.Item key={v} onClick={() => applyTheme(v)} className={cn(item, resolved === v && "font-semibold")}>
                  <Icon className="mr-2 size-4 shrink-0 text-muted-foreground" />{label}{resolved === v && <IconCheck className="ml-auto size-3.5 text-primary" />}
                </Menu.Item>
              ))}
            </Submenu>
            <Menu.Separator className={sep} />
            {/* reference order; Equipe is AdsForge's own (owner only) */}
            <Menu.Group>
              {link("/configuracoes/pagamento", IconCreditCard, "Pagamento", true)}
              {link("/configuracoes?aba=conta", IconUserCircle, "Conta")}
              {role === "dono" && link("/configuracoes?aba=equipe", IconUsers, "Equipe")}
              {link("/configuracoes?aba=notificacoes", IconBell, "Notificações")}
              {link("/configuracoes/integracoes", IconPlugConnected, "Integrações/MCP")}
              {link("/configuracoes/automacao", IconShieldCheck, "Automação")}
              {link("/conexoes", Facebook, "Perfis Facebook")}
            </Menu.Group>
            <Menu.Separator className={sep} />
            <UsageMenuItem />
            <Menu.Separator className={sep} />
            <Menu.Item onClick={() => void signOut()} className={cn(item, "text-[oklch(0.637_0.237_25.331)] data-[highlighted]:bg-destructive/10")}><IconLogout className={iconClass} />Sair</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
