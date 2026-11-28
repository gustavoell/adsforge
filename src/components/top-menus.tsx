"use client";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { Bell, BellOff, ChartPie, Check, ChevronRight, CircleUser, Globe, Headset, LogOut, Monitor, Moon, Settings, Sun, Users, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Modal } from "@/components/app/modal";
import { Dica } from "@/components/dica";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

export type Notice = { id: string; title: string; text: string; ok: boolean; at: string };

// menus do topo como na referência: fundo #141827 (bg-card), entrada e saída de 150 ms com fade + zoom 95%
const anim = "origin-[var(--transform-origin)] outline-none transition-[opacity,scale,translate] duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0";

const quando = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return `há ${Math.round(min / 1440)} d`;
};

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
      <Popover.Trigger aria-label={naoLidas.length ? `Notificações (${naoLidas.length} não lidas)` : "Notificações"} className="relative flex size-9 items-center justify-center rounded-[8px] text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[popup-open]:bg-accent">
        <Bell className="size-5" />
        {naoLidas.length > 0 && <span aria-hidden className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-background bg-red-500 px-1 text-[11px] font-bold text-white">{naoLidas.length > 9 ? "9+" : naoLidas.length}</span>}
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
                      <span className={cn("flex size-8 items-center justify-center rounded-full", n.ok ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400")}><Icon className="size-3.5" /></span>
                      <span className="min-w-0">
                        <span className="block text-sm leading-tight font-semibold">{n.title}</span>
                        {n.text && <span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">{n.text}</span>}
                      </span>
                      <span className="pt-0.5 text-[11px] whitespace-nowrap text-muted-foreground/70">{quando(n.at)}</span>
                    </button>
                  </li>
                );
              })}
              {!items.length && <li className="flex flex-col items-center gap-2 px-4 py-8"><BellOff className="size-8 text-muted-foreground/40" /><p className="text-sm text-muted-foreground">Nenhuma notificação</p></li>}
            </ul>
            <Link href="/historico" onClick={() => setOpen(false)} className="block border-t border-border px-4 py-3 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground">Ver histórico</Link>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
    {/* o item abre numa janela, sem tirar a pessoa da tela em que está */}
    <Modal bare open={!!aberta} onClose={() => setAberta(null)} className="max-w-[56rem]" cancelLabel="Fechar" finishLabel="Ver histórico" onFinish={() => { setAberta(null); router.push("/historico"); }}
      title={aberta && <><span className={cn("flex size-9 items-center justify-center rounded-full", aberta.ok ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400")}>{aberta.ok ? <Check className="size-4" /> : <X className="size-4" />}</span>{aberta.title}</>}>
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
    <button type="button" aria-label="Contato: abrir o chat de atendimento" onClick={() => window.dispatchEvent(new Event("ajuda:abrir"))} className="relative flex h-[26px] items-center gap-1.5 rounded-[10px] border border-[#25d366]/70 bg-[#25d366]/10 px-2.5 py-1 text-xs font-medium text-[#0f7a3d] outline-none transition-colors before:absolute before:inset-x-0 before:-inset-y-[11px] before:content-[''] hover:bg-[#25d366]/15 focus-visible:ring-2 focus-visible:ring-[#0f7a3d] focus-visible:ring-offset-1 dark:border-[#25d366]/60 dark:bg-[#25d366]/15 dark:text-[#25d366] dark:hover:bg-[#25d366]/25 dark:focus-visible:ring-[#25d366]">
      <Headset className="-my-px size-4" /><span className="hidden sm:inline">Contato</span>
    </button>
  );
}

// pílula de uso do mês (no lugar do medidor de plano da referência; o AdsForge não tem limite de plano)
export function UsagePill({ count }: { count: number }) {
  const hoje = new Date();
  const resta = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate() - hoje.getDate();
  const dica = (
    <>
      <p>{count.toLocaleString("pt-BR")} anúncios criados neste mês</p>
      <p className="text-background/60">{resta === 1 ? "1 dia restante" : `${resta} dias restantes`} no mês</p>
    </>
  );
  return (
    <Dica side="bottom" text={dica}>
      <Link href="/fila" className="flex h-[27px] items-center gap-2 rounded-[10px] border border-border bg-muted/40 px-2.5 transition-colors hover:bg-muted/70">
        <ChartPie className="size-3.5 text-primary" />
        <span className="text-[9px] text-muted-foreground">este mês</span>
        <span className="text-[11px] font-medium tabular-nums">{count.toLocaleString("pt-BR")} anúncios</span>
      </Link>
    </Dica>
  );
}

const PAPEL: Record<string, string> = { dono: "Dono", gestor: "Gestor", visualizador: "Visualizador" };

type Tema = "claro" | "escuro" | "sistema";
const TEMAS: { v: Tema; label: string; icon: LucideIcon }[] = [
  { v: "claro", label: "Claro", icon: Sun }, { v: "escuro", label: "Escuro", icon: Moon }, { v: "sistema", label: "Sistema", icon: Monitor },
];

// medidas do menu do usuário da referência: itens de 32px, raio 6, ícone 16px a 16px do texto, divisórias de ponta a ponta
const item = "flex h-8 w-full cursor-default items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm leading-5 outline-none select-none data-[highlighted]:bg-accent data-[popup-open]:bg-accent";
const icone = "mr-2 size-4 shrink-0 text-muted-foreground";
const sep = "-mx-1 my-1 h-px bg-border";
// submenus abrem à esquerda, com o topo no item, deslizando da direita
const subPopup = cn("min-w-32 rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-lg data-[starting-style]:translate-x-2", anim);

// bandeira de 16px desenhada (emoji de bandeira não aparece no Windows)
const Bandeira = () => (
  <svg viewBox="0 0 20 14" aria-hidden className="h-3 w-4 shrink-0 rounded-[2px]">
    <rect width="20" height="14" fill="#009c3b" /><path d="M10 1.5 18.5 7 10 12.5 1.5 7z" fill="#ffdf00" /><circle cx="10" cy="7" r="3" fill="#002776" />
  </svg>
);

function Submenu({ label, icon: Icon, children }: { label: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger className={item}><Icon className={icone} />{label}<ChevronRight className="ml-auto size-4 text-muted-foreground" /></Menu.SubmenuTrigger>
      <Menu.Portal>
        <Menu.Positioner side="left" align="start" sideOffset={8} className="z-50 outline-none">
          <Menu.Popup className={subPopup}>{children}</Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.SubmenuRoot>
  );
}

export function UserMenu({ name, email, role, adsNoMes }: { name: string; email: string; role: string; adsNoMes: number }) {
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
    window.location.href = "/login";
  }
  function aplicarTema(t: Tema) {
    localStorage.setItem("tema", t);
    setTema(t);
  }
  const resolvido: Tema = escuro ? "escuro" : "claro";
  const link = (href: string, Icon: LucideIcon, label: string) => (
    <Menu.LinkItem closeOnClick render={<Link href={href} />} className={item}><Icon className={icone} />{label}</Menu.LinkItem>
  );
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="Menu do usuário" className="flex size-9 items-center justify-center rounded-full border-2 border-primary/20 outline-none transition-colors duration-150 hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[popup-open]:border-primary/50">
        <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">{initials}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={8} className="z-50 outline-none">
          <Menu.Popup className={cn("w-64 rounded-[14px] border border-border bg-card p-1 text-card-foreground shadow-md data-[starting-style]:-translate-y-2", anim)}>
            <div className="flex items-center gap-3 p-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">{initials}</span>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{name}</p>
                <p className="break-words text-xs text-muted-foreground">{email}</p>
                <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-px text-[10px] font-semibold text-primary">{PAPEL[role] ?? role}</span>
              </div>
            </div>
            <Menu.Separator className={sep} />
            <Submenu label="Idioma" icon={Globe}>
              <Menu.Item className={cn(item, "font-semibold")}><Bandeira />Português (BR)<Check className="ml-auto size-3.5 text-primary" /></Menu.Item>
            </Submenu>
            <Submenu label="Tema" icon={escuro ? Moon : Sun}>
              {TEMAS.map(({ v, label, icon: Icon }) => (
                <Menu.Item key={v} onClick={() => aplicarTema(v)} className={cn(item, resolvido === v && "font-semibold")}>
                  <Icon className="size-4 shrink-0 text-muted-foreground" />{label}{resolvido === v && <Check className="ml-auto size-3.5 text-primary" />}
                </Menu.Item>
              ))}
            </Submenu>
            <Menu.Separator className={sep} />
            {link("/configuracoes?aba=conta", CircleUser, "Conta")}
            {role === "dono" && link("/configuracoes?aba=equipe", Users, "Equipe")}
            {link("/configuracoes?aba=notificacoes", Bell, "Notificações")}
            {link("/conexoes", Settings, "Perfis Facebook")}
            <Menu.Separator className={sep} />
            {/* bloco fixo, como o "Uso do plano" da referência (o AdsForge não tem limite de plano) */}
            <div className="flex items-center gap-2 px-3 py-2.5">
              <ChartPie className={icone} />
              <span className="min-w-0 flex-1"><span className="block text-sm">Uso do mês</span><span className="block text-xs text-muted-foreground tabular-nums">{adsNoMes.toLocaleString("pt-BR")} anúncios criados</span></span>
            </div>
            <Menu.Separator className={sep} />
            <Menu.Item onClick={() => void sair()} className={cn(item, "text-[oklch(0.637_0.237_25.331)] data-[highlighted]:bg-destructive/10")}><LogOut className={icone} />Sair</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
