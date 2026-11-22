"use client";
import { Bell, LogOut, Moon, Settings, User } from "lucide-react";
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
      trigger={<span className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"><Bell className="size-[18px]" /></span>}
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

export function UserMenu({ name, email, isDono }: { name: string; email: string; isDono: boolean }) {
  const initials = (name || "?").split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const avatar = (size: string) => <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-white", size)}>{initials}</span>;
  const item = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[14px] transition-colors hover:bg-secondary";
  async function sair() {
    await createClient().auth.signOut();
    window.location.href = "/login";
  }
  function tema() {
    const dark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("tema", dark ? "escuro" : "claro");
  }
  return (
    <Dropdown label="Menu do perfil" className="w-64 p-1.5" trigger={avatar("size-8 text-xs")}>
      {(close) => (
        <>
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            {avatar("size-9 text-sm")}
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold">{name}</p>
              <p className="truncate text-[12px] text-subtle-foreground">{email}</p>
            </div>
          </div>
          <div className="my-1 border-t border-border" />
          <button type="button" className={item} onClick={tema}><Moon className="size-4 text-muted-foreground" /> Tema claro/escuro</button>
          <Link href="/conexoes" onClick={close} className={item}><User className="size-4 text-muted-foreground" /> Conexões</Link>
          {isDono && <Link href="/configuracoes" onClick={close} className={item}><Settings className="size-4 text-muted-foreground" /> Configurações</Link>}
          <div className="my-1 border-t border-border" />
          <button type="button" className={cn(item, "text-red-400")} onClick={() => void sair()}><LogOut className="size-4" /> Sair</button>
        </>
      )}
    </Dropdown>
  );
}
