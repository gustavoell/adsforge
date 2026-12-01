"use client";
import { Archive, ArchiveRestore, Ban, Check, ClipboardCheck, Copy, Eye, Megaphone, MoreVertical, Pencil, RefreshCw, Repeat, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { editarConta } from "./actions";
import { copyText } from "@/lib/copy";

const sep = "my-1 h-px bg-white/8";
const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-secondary [&_svg]:size-4 [&_svg]:text-muted-foreground";

export function CopyId({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs">
      {value}
      <button
        type="button" aria-label="Copiar ID" title="Copiar ID"
        onClick={() => { void copyText(value).then((ok) => { if (!ok) return; setDone(true); setTimeout(() => setDone(false), 1500); }); }}
        className="inline-flex items-center gap-1 rounded p-0.5 font-sans text-muted-foreground hover:text-foreground"
      >
        {done ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
      </button>
    </span>
  );
}

export function ContaMenu({ id, archived, ownership, dono, onEdit, onDetails, onRejeitados, onSetup, onLimpeza, onSync }: {
  id: string; archived: boolean; ownership: string; dono: boolean; onEdit: () => void; onDetails: () => void;
  onRejeitados: () => void; onSetup: () => void; onLimpeza: () => void; onSync: () => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const [shown, setShown] = useState(false);
  const [, start] = useTransition();

  useEffect(() => {
    if (!pos) return;
    const t = requestAnimationFrame(() => setShown(true));
    const close = () => { setShown(false); setPos(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); btn.current?.focus(); } };
    const click = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-conta-menu]") && !btn.current?.contains(e.target as Node)) close(); };
    document.addEventListener("keydown", key); document.addEventListener("mousedown", click);
    window.addEventListener("scroll", close, true); window.addEventListener("resize", close);
    return () => { cancelAnimationFrame(t); document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [pos]);

  const close = () => { setShown(false); setPos(null); };
  const patch = (fields: Record<string, string>) => {
    close();
    const fd = new FormData(); fd.set("id", id); Object.entries(fields).forEach(([k, v]) => fd.set(k, v));
    start(() => editarConta(fd));
  };

  return (
    <>
      <button
        ref={btn} type="button" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={!!pos}
        onClick={() => { if (pos) return close(); const r = btn.current!.getBoundingClientRect(); setPos({ top: r.bottom + 4, right: window.innerWidth - r.right }); }}
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
      ><MoreVertical className="size-4" /></button>
      {pos && createPortal(
        <div
          data-conta-menu role="menu" style={{ top: pos.top, right: pos.right }}
          className={`fixed z-50 w-56 rounded-xl border border-white/10 bg-card p-1 shadow-2xl transition duration-150 ${shown ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`}
        >
          {dono && <>
            <button role="menuitem" className={item} onClick={() => { close(); onEdit(); }}><Pencil /> Editar apelido</button>
            <div role="separator" className={sep} />
          </>}
          <Link role="menuitem" className={item} href={`/campanhas?contas=${id}`} onClick={close}><Megaphone /> Ver Campanhas</Link>
          <button role="menuitem" className={item} onClick={() => { close(); onRejeitados(); }}><Ban /> Ver anúncios rejeitados</button>
          <button role="menuitem" className={item} onClick={() => { close(); onDetails(); }}><Eye /> Ver detalhes</button>
          <div role="separator" className={sep} />
          <button role="menuitem" className={item} onClick={() => { close(); onSetup(); }}><ClipboardCheck /> Verificar setup</button>
          {dono && <>
            <div role="separator" className={sep} />
            <button role="menuitem" className={cn(item, "text-destructive hover:bg-destructive/10 [&_svg]:text-destructive")} onClick={() => { close(); onLimpeza(); }}><Trash2 /> Fazer limpeza</button>
            <div role="separator" className={sep} />
            <button role="menuitem" className={item} onClick={() => { close(); onSync(); }}><RefreshCw /> Sincronizar</button>
            {/* só no AdsForge (decisão do dono): origem e arquivamento */}
            <div role="separator" className={sep} />
            <button role="menuitem" className={item} onClick={() => patch({ ownership: ownership === "propria" ? "cliente" : "propria" })}><Repeat /> Marcar como {ownership === "propria" ? "cliente" : "própria"}</button>
            <button role="menuitem" className={item} onClick={() => patch({ archived: String(!archived) })}>{archived ? <ArchiveRestore /> : <Archive />} {archived ? "Desarquivar" : "Arquivar"}</button>
          </>}
        </div>,
        document.body,
      )}
    </>
  );
}
