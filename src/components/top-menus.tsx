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
import { Dica } from "@/components/dica";
import {
  IconAlertTriangle, IconBell, IconBellOff, IconChartPie, IconCheck, IconCreditCard, IconDeviceDesktop, IconHeadsetChat, IconLanguage, IconLogout, IconMoon,
  IconSun, IconUserCircle, IconUsers,
} from "@/components/icons/tabler";
import { IconPlugConnected } from "@/components/icons/tabler-ajuda";
import { IconShieldCheck } from "@/components/icons/tabler-conexoes";
import { INDISPONIVEL } from "@/components/indisponivel";
import { historicoMensal } from "@/app/(app)/configuracoes/pagamento/historico";
import { relativeTime } from "@/lib/fila";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

type Icone = ComponentType<{ className?: string }>;

export type Notice = { id: string; title: string; text: string; ok: boolean; at: string };

// menus do topo como na referência: fundo #141827 (bg-card), entrada e saída de 150 ms com fade + zoom 95%
const anim = "origin-[var(--transform-origin)] outline-none transition-[opacity,scale,translate] duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0";

// sino da referência: painel de 384px, 4px abaixo, itens em grade [círculo | texto | hora]; o foco vai para o 1º item.
// Não lidas (ids guardados no navegador em "notif-lidas"): selo vermelho no sino e faixa azul no item; abrir o item marca como lido
export function NotificationsBell({ items }: { items: Notice[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [lidas, setLidas] = useState<ReadonlySet<string> | null>(null); // null até ler o navegador (sem selo no HTML do servidor)
  const [aberta, setAberta] = useState<Notice | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
    try { setLidas(new Set(JSON.parse(localStorage.getItem("notif-lidas") ?? "[]") as string[])); } catch { setLidas(new Set()); }
  }, []);
  const marcar = (ids: string[]) => setLidas((l) => { const n = new Set([...(l ?? []), ...ids]); localStorage.setItem("notif-lidas", JSON.stringify([...n].slice(-200))); return n; });
  const naoLidas = lidas ? items.filter((n) => !lidas.has(n.id)) : [];
  const linha = "outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40";
  return (
    <>
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={naoLidas.length ? `Notificações, ${naoLidas.length} ${naoLidas.length === 1 ? "não lida" : "não lidas"}` : "Notificações"} className="relative flex size-9 items-center justify-center rounded-[8px] text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[popup-open]:bg-accent">
        <IconBell className="size-5" />
        {naoLidas.length > 0 && <span aria-hidden className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-background bg-destructive px-1 text-[11px] font-bold text-white">{naoLidas.length > 9 ? "9+" : naoLidas.length}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={4} className="z-50">
          <Popover.Popup className={cn("w-96 rounded-[8px] border border-border bg-card text-card-foreground shadow-md data-[starting-style]:-translate-y-2", anim)}>
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
              <Popover.Title className="text-sm font-semibold">Notificações</Popover.Title>
              {naoLidas.length > 0 && <button type="button" onClick={() => marcar(naoLidas.map((n) => n.id))} className="text-xs text-primary hover:underline">Marcar todas como lidas</button>}
            </div>
            <ul className="max-h-[420px] divide-y divide-border overflow-y-auto">
              {items.map((n) => {
                const Icon = n.ok ? Check : X;
                return (
                  <li key={n.id}>
                    <button type="button" onClick={() => { setOpen(false); marcar([n.id]); setAberta(n); }} className={cn("grid w-full grid-cols-[32px_1fr_auto] items-start gap-3 px-4 py-3 text-left", linha, lidas && !lidas.has(n.id) && "border-l-2 border-primary bg-primary/5")}>
                      <span className={cn("flex size-8 items-center justify-center rounded-full", n.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}><Icon className="size-3.5" /></span>
                      <span className="min-w-0">
                        <span className="block text-sm leading-tight font-semibold">{n.title}</span>
                        {n.text && <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted-foreground">{n.text}</span>}
                      </span>
                      {/* como o sino da referência (formatDistanceToNow, o mesmo do cartão da Fila): "há 15 minutos", "há cerca de 3 horas" */}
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
    {/* o item abre numa janela, sem tirar a pessoa da tela em que está */}
    <Modal bare open={!!aberta} onClose={() => setAberta(null)} className="max-w-[56rem]" cancelLabel="Fechar" finishLabel="Ver histórico" onFinish={() => { setAberta(null); router.push("/historico"); }}
      title={aberta && <><span className={cn("flex size-9 items-center justify-center rounded-full", aberta.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>{aberta.ok ? <Check className="size-4" /> : <X className="size-4" />}</span>{aberta.title}</>}>
      {aberta && (
        <div className="space-y-2 text-sm">
          <span className="inline-block rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold uppercase text-muted-foreground">Atividade</span>
          {aberta.text && <p>{aberta.text}</p>}
          <p className="text-muted-foreground">{new Date(aberta.at).toLocaleString("pt-BR")}</p>
        </div>
      )}
    </Modal>
    </>
  );
}

// botão verde "Contato" da referência: abre o painel de atendimento do canto (help-bubble.tsx), sem sair da tela
export function HelpPill() {
  return (
    <button type="button" aria-label="Contato: abrir o chat de atendimento" onClick={() => window.dispatchEvent(new Event("ajuda:abrir"))} className="relative flex h-[26px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#25d366]/70 bg-[#25d366]/10 px-2.5 py-1 text-xs font-medium text-[#0f7a3d] outline-none transition-colors before:absolute before:inset-x-0 before:-inset-y-[11px] before:content-[''] hover:bg-[#25d366]/15 focus-visible:ring-2 focus-visible:ring-[#0f7a3d] focus-visible:ring-offset-1 dark:border-[#25d366]/60 dark:bg-[#25d366]/15 dark:text-[#25d366] dark:hover:bg-[#25d366]/25 dark:focus-visible:ring-[#25d366]">
      <IconHeadsetChat className="-my-px size-4" /><span className="hidden sm:inline">Contato</span>
    </button>
  );
}

// selo vermelho da referência quando há perfil com token vencido; aqui leva direto a Perfis Facebook para reconectar
export function TokensExpirados({ n }: { n: number }) {
  const texto = n === 1 ? "1 token expirado" : `${n} tokens expirados`;
  return (
    <Link href="/conexoes" aria-label={`${texto}: reconectar em Perfis Facebook`} className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-destructive-soft px-2.5 text-xs font-medium text-destructive outline-none transition-colors animate-in fade-in duration-300 hover:bg-destructive/20 focus-visible:ring-2 focus-visible:ring-ring">
      <IconAlertTriangle className="size-3.5 shrink-0" /><span className="sm:hidden">{n}</span><span className="hidden sm:inline">{texto}</span>
    </Link>
  );
}

// uso real do mês: anúncios criados pelo AdsForge desde o dia 1 (São Paulo), pela mesma conta do Histórico de Uso; null até chegar
function useUsoDoMes() {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    void createClient().rpc("created_per_day", { p_days: 31 }).eq("level", "ad")
      .then(({ data, error }) => { if (vivo && !error) setN(historicoMensal((data ?? []) as { day: string; level: string; n: number }[]).at(-1)!.n); });
    return () => { vivo = false; };
  }, []);
  return n;
}
const anuncios = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR")} ${n === 1 ? "anúncio" : "anúncios"}`);

// pílula do plano da referência: o AdsForge não tem plano nem limite, então mostra o uso do mês e leva ao Histórico de Uso
export function UsagePill() {
  const n = useUsoDoMes();
  return (
    <Dica side="bottom" text={<div className="space-y-0.5"><p>{anuncios(n)} criados este mês</p><p className="text-muted-foreground">Sem limite de plano · ver Histórico de Uso</p></div>}>
      <Link href="/configuracoes/pagamento" aria-label={`Uso do mês: ${anuncios(n)} criados`} className="flex h-[27px] items-center gap-2 rounded-[10px] border border-border bg-muted/40 px-2.5 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary">
        <IconChartPie className="size-3.5 shrink-0 text-primary" />
        <span className="hidden flex-col items-center gap-0.5 sm:flex">
          <span className="text-[11px] leading-none font-semibold tabular-nums">{n === null ? "—" : n.toLocaleString("pt-BR")}</span>
          <span className="text-center text-[9px] leading-none text-muted-foreground">Anúncios no mês</span>
        </span>
      </Link>
    </Dica>
  );
}

// item "Uso do plano" do menu do usuário: monta ao abrir o menu, então lê o número na hora
function UsoNoMenu() {
  const n = useUsoDoMes();
  return (
    <Menu.LinkItem closeOnClick render={<Link href="/configuracoes/pagamento" />} className="flex cursor-pointer items-center justify-between rounded-[6px] px-3 py-2.5 outline-none data-[highlighted]:bg-accent">
      <div className="flex min-w-0 items-center gap-2">
        <IconChartPie className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0"><span className="block text-sm text-foreground">Uso do mês</span><span className="block text-[11px] text-muted-foreground">{anuncios(n)} criados · sem limite</span></div>
      </div>
      <div className="relative ml-2 size-10 shrink-0">
        <svg viewBox="0 0 36 36" className="size-10 -rotate-90" aria-hidden><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="2.5" className={n ? "text-primary" : "text-muted/20"} /></svg>
        <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums">{n === null ? "—" : n > 999 ? `${Math.floor(n / 1000)}k` : n}</span>
      </div>
    </Menu.LinkItem>
  );
}

const PAPEL: Record<string, string> = { dono: "Dono", gestor: "Gestor", visualizador: "Visualizador" };

type Tema = "claro" | "escuro" | "sistema";
const TEMAS: { v: Tema; label: string; icon: Icone }[] = [
  { v: "claro", label: "Claro", icon: IconSun }, { v: "escuro", label: "Escuro", icon: IconMoon }, { v: "sistema", label: "Sistema", icon: IconDeviceDesktop },
];

// medidas do menu do usuário da referência: itens de 32px, raio 6, ícone 16px a 16px do texto, divisórias de ponta a ponta
const item = "flex h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm leading-5 outline-none select-none data-[highlighted]:bg-accent data-[popup-open]:bg-accent";
const icone = "mr-2 size-4 shrink-0 text-muted-foreground";
const sep = "-mx-1 my-1 h-px bg-border";
// submenus abrem à esquerda, com o topo no item, deslizando da direita
const subPopup = cn("min-w-32 rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-lg data-[starting-style]:translate-x-2", anim);

// bandeira de 16px desenhada (emoji de bandeira não aparece no Windows)
const Bandeira = () => (
  <svg viewBox="0 0 20 14" aria-hidden className="mr-2 h-3 w-4 shrink-0 rounded-[2px]">
    <rect width="20" height="14" fill="#009c3b" /><path d="M10 1.5 18.5 7 10 12.5 1.5 7z" fill="#ffdf00" /><circle cx="10" cy="7" r="3" fill="#002776" />
  </svg>
);

function Submenu({ label, icon: Icon, children }: { label: string; icon: Icone; children: React.ReactNode }) {
  return (
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger className={item}><Icon className={icone} />{label}<ChevronRight className="ml-auto size-4 text-muted-foreground" /></Menu.SubmenuTrigger>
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
  // só aparece com o menu aberto (no navegador), então ler o localStorage aqui não muda o HTML do servidor
  const [tema, setTema] = useState<Tema>(() => { try { return (localStorage.getItem("tema") as Tema | null) ?? "escuro"; } catch { return "escuro"; } });
  const [escuro, setEscuro] = useState(true); // tema resolvido (com "Sistema", o do aparelho)
  // como na referência: o ✓ vai para o tema resolvido e, com "Sistema", a troca do aparelho vale na hora
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const aplicar = () => { const d = tema === "escuro" || (tema === "sistema" && mq.matches); document.documentElement.classList.toggle("dark", d); setEscuro(d); };
    aplicar();
    if (tema !== "sistema") return;
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, [tema]);
  async function sair() {
    await createClient().auth.signOut();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa no logout para limpar estado do cliente e cache da sessão
    window.location.href = "/login";
  }
  function aplicarTema(t: Tema) {
    localStorage.setItem("tema", t);
    setTema(t);
  }
  const resolvido: Tema = escuro ? "escuro" : "claro";
  // off: abre uma tela só visual (indisponível), por isso leva a dica
  const link = (href: string, Icon: Icone, label: string, off?: boolean) => (
    <Menu.LinkItem closeOnClick render={<Link href={href} />} title={off ? INDISPONIVEL : undefined} className={item}><Icon className={icone} />{label}</Menu.LinkItem>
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
                <span className="mt-1 inline-flex w-fit items-center rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">{PAPEL[role] ?? role}</span>
              </div>
            </div>
            <Menu.Separator className={sep} />
            <Submenu label="Idioma" icon={IconLanguage}>
              <Menu.Item className={cn(item, "font-semibold")}><Bandeira />Português (BR)<IconCheck className="ml-auto size-3.5 text-primary" /></Menu.Item>
            </Submenu>
            <Submenu label="Tema" icon={escuro ? IconMoon : IconSun}>
              {TEMAS.map(({ v, label, icon: Icon }) => (
                <Menu.Item key={v} onClick={() => aplicarTema(v)} className={cn(item, resolvido === v && "font-semibold")}>
                  <Icon className="mr-2 size-4 shrink-0 text-muted-foreground" />{label}{resolvido === v && <IconCheck className="ml-auto size-3.5 text-primary" />}
                </Menu.Item>
              ))}
            </Submenu>
            <Menu.Separator className={sep} />
            {/* ordem da referência; Equipe é do AdsForge (só dono) */}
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
            <UsoNoMenu />
            <Menu.Separator className={sep} />
            <Menu.Item onClick={() => void sair()} className={cn(item, "text-[oklch(0.637_0.237_25.331)] data-[highlighted]:bg-destructive/10")}><IconLogout className={icone} />Sair</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
