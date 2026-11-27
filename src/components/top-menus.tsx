"use client";
import { Bell, Check, ChevronRight, Gauge, Globe, LogOut, MessageCircle, Moon, Settings, User, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

export type Notice = { id: string; text: string; ok: boolean; at: string };

// menu suspenso do topo: fecha com clique fora ou Esc
function Dropdown({ trigger, label, children, className }: { trigger: ReactNode; label: string; children: (close: () => void) => ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center rounded-full transition-opacity hover:opacity-85">
        {trigger}
      </button>
      {open && (
        <div className={cn("animate-in fade-in-0 zoom-in-95 slide-in-from-top-1 absolute right-0 z-30 mt-2 rounded-xl border border-border bg-popover text-popover-foreground shadow-xl shadow-black/40 duration-150", className)}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const quando = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return `há ${Math.round(min / 1440)} d`;
};

export function NotificationsBell({ items }: { items: Notice[] }) {
  return (
    <Dropdown
      label="Notificações" className="w-80"
      trigger={<span className="flex size-9 items-center justify-center rounded-[8px] text-foreground hover:bg-secondary"><Bell className="size-5" /></span>}
    >
      {(close) => (
        <>
          <p className="border-b border-border px-4 py-3 text-[14px] font-semibold">Notificações</p>
          <ul className="max-h-80 overflow-y-auto py-1">
            {items.map((n) => (
              <li key={n.id} className="flex gap-2.5 px-4 py-2.5 transition-colors hover:bg-secondary">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.ok ? "bg-emerald-400" : "bg-red-400")} />
                <div className="min-w-0">
                  <p className="text-[13px] leading-snug">{n.text}</p>
                  <p className="text-[11px] text-subtle-foreground">{quando(n.at)}</p>
                </div>
              </li>
            ))}
            {!items.length && <li className="px-4 py-8 text-center text-[13px] text-subtle-foreground">Nenhuma notificação.</li>}
          </ul>
          <Link href="/historico" onClick={close} className="block border-t border-border px-4 py-2.5 text-center text-[13px] text-primary hover:underline">Ver histórico</Link>
        </>
      )}
    </Dropdown>
  );
}

// pílula verde do topo (no lugar do "Contato" da referência): leva à Central de Ajuda
export function HelpPill() {
  return (
    <Link href="/ajuda" className="flex h-[26px] items-center gap-1.5 rounded-[10px] border border-emerald-500/60 bg-emerald-500/15 px-2.5 text-[12px] font-medium text-[#25d366] transition-colors hover:bg-emerald-500/25">
      <MessageCircle className="size-3.5" /> Ajuda
    </Link>
  );
}

// pílula de uso do mês (no lugar do medidor de plano da referência)
export function UsagePill({ count }: { count: number }) {
  return (
    <Link href="/fila" title="Anúncios criados neste mês" className="flex h-[27px] items-center gap-2 rounded-[10px] border border-border bg-muted/40 px-2.5 transition-colors hover:border-primary/50">
      <Gauge className="size-3.5 text-primary" />
      <span className="text-[9px] text-muted-foreground">este mês</span>
      <span className="text-[11px] font-medium tabular-nums">{count.toLocaleString("pt-BR")} anúncios</span>
    </Link>
  );
}

const PAPEL: Record<string, string> = { dono: "Dono", gestor: "Gestor", visualizador: "Visualizador" };

export function UserMenu({ name, email, role, adsNoMes }: { name: string; email: string; role: string; adsNoMes: number }) {
  const initials = (name || "?").split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const [sub, setSub] = useState<"idioma" | "tema" | null>(null);
  const item = "flex h-[30px] w-full items-center gap-2.5 rounded-[6px] px-2 text-left text-[14px] transition-colors hover:bg-secondary";
  async function sair() {
    await createClient().auth.signOut();
    window.location.href = "/login";
  }
  function tema(escuro: boolean) {
    document.documentElement.classList.toggle("dark", escuro);
    localStorage.setItem("tema", escuro ? "escuro" : "claro");
  }
  const escuro = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  return (
    <Dropdown
      label="Menu do usuário" className="w-[243px] p-[5px]"
      trigger={<span className="flex size-9 items-center justify-center rounded-full border-2 border-primary/20"><span className="flex size-8 items-center justify-center rounded-full bg-primary text-[14px] font-semibold text-white">{initials}</span></span>}
    >
      {(close) => (
        <>
          <div className="flex items-center gap-2.5 px-2.5 py-3">
            <span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-primary text-[14px] font-semibold text-white">{initials}</span>
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold">{name}</p>
              <p className="truncate text-[12px] text-muted-foreground">{email}</p>
              <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-px text-[10px] font-semibold text-primary">{PAPEL[role] ?? role}</span>
            </div>
          </div>
          <div className="my-1 border-t border-border" />
          <button type="button" className={item} onClick={() => setSub(sub === "idioma" ? null : "idioma")} aria-expanded={sub === "idioma"}><Globe className="size-4 text-muted-foreground" /> <span className="flex-1">Idioma</span><ChevronRight className={cn("size-4 text-muted-foreground transition-transform", sub === "idioma" && "rotate-90")} /></button>
          {sub === "idioma" && <div className="ml-6"><span className={cn(item, "cursor-default")}><Check className="size-4 text-primary" /> Português (Brasil)</span></div>}
          <button type="button" className={item} onClick={() => setSub(sub === "tema" ? null : "tema")} aria-expanded={sub === "tema"}><Moon className="size-4 text-muted-foreground" /> <span className="flex-1">Tema</span><ChevronRight className={cn("size-4 text-muted-foreground transition-transform", sub === "tema" && "rotate-90")} /></button>
          {sub === "tema" && (
            <div className="ml-6">
              <button type="button" className={item} onClick={() => tema(true)}>{escuro ? <Check className="size-4 text-primary" /> : <span className="size-4" />} Escuro</button>
              <button type="button" className={item} onClick={() => tema(false)}>{!escuro ? <Check className="size-4 text-primary" /> : <span className="size-4" />} Claro</button>
            </div>
          )}
          <div className="my-1 border-t border-border" />
          <Link href="/configuracoes?aba=conta" onClick={close} className={item}><User className="size-4 text-muted-foreground" /> Conta</Link>
          {role === "dono" && <Link href="/configuracoes?aba=equipe" onClick={close} className={item}><Users className="size-4 text-muted-foreground" /> Equipe</Link>}
          <Link href="/configuracoes?aba=notificacoes" onClick={close} className={item}><Bell className="size-4 text-muted-foreground" /> Notificações</Link>
          <Link href="/conexoes" onClick={close} className={item}><Settings className="size-4 text-muted-foreground" /> Perfis Facebook</Link>
          <div className="my-1 border-t border-border" />
          <Link href="/fila" onClick={close} className="flex items-center gap-2.5 rounded-[6px] px-2.5 py-2 transition-colors hover:bg-secondary">
            <Gauge className="size-4 text-muted-foreground" />
            <span className="min-w-0 flex-1"><span className="block text-[14px]">Uso do mês</span><span className="block text-[12px] text-muted-foreground tabular-nums">{adsNoMes.toLocaleString("pt-BR")} anúncios criados</span></span>
          </Link>
          <div className="my-1 border-t border-border" />
          <button type="button" className={cn(item, "text-red-500")} onClick={() => void sair()}><LogOut className="size-4" /> Sair</button>
        </>
      )}
    </Dropdown>
  );
}
