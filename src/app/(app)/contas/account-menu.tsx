"use client";
import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconAlertCircle, IconArrowRight, IconChartBar, IconFolder, IconRefresh, IconTag } from "@/components/icons/tabler";
import { IconDotsVertical } from "@/components/icons/tabler-campaigns";
import { IconShieldCheck } from "@/components/icons/tabler-connections";
import { IconEraser, IconFlame, IconTestPipe } from "@/components/icons/tabler-accounts";
import { cn } from "@/lib/utils";
import { copyText } from "@/lib/copy";

// reference menu sizes: w-48, 32px item (px-2 py-1.5; "Ver anúncios rejeitados" wraps to 2 lines), leading icon size-4 with mr-2, arrow ml-auto on links, separator -mx-1
const sep = "-mx-1 my-1 h-px bg-border";
const item = "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent [&>svg:first-child]:mr-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg:not([class*='text-'])]:text-muted-foreground";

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
        {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      </button>
    </span>
  );
}

export function AccountMenu({ id, isOwner, canWrite, onEdit, onDetails, onTest, onWarmup, onSetup, onCleanup, onSync }: {
  id: string; isOwner: boolean; canWrite: boolean; onEdit: () => void; onDetails: () => void; onTest: () => void; onWarmup: () => void; onSetup: () => void; onCleanup: () => void; onSync: () => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!pos) return;
    const t = requestAnimationFrame(() => setShown(true));
    const close = () => { setShown(false); setPos(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); btn.current?.focus(); } };
    const click = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-conta-menu]") && !btn.current?.contains(e.target as Node)) close(); };
    document.addEventListener("keydown", key); document.addEventListener("mousedown", click);
    // focusing the button (column pinned to the right) scrolls the table sideways without moving the button: only closes if the button moved
    const r0 = btn.current?.getBoundingClientRect();
    const scroll = () => { const r = btn.current?.getBoundingClientRect(); if (!r || !r0 || Math.abs(r.top - r0.top) > 1 || Math.abs(r.right - r0.right) > 1) close(); };
    window.addEventListener("scroll", scroll, true); window.addEventListener("resize", close);
    return () => { cancelAnimationFrame(t); document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); window.removeEventListener("scroll", scroll, true); window.removeEventListener("resize", close); };
  }, [pos]);

  const close = () => { setShown(false); setPos(null); };

  return (
    <>
      <button
        ref={btn} type="button" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={!!pos}
        onClick={() => { if (pos) return close(); const r = btn.current!.getBoundingClientRect();
          // ~354px menu: with no room below, it opens upwards
          setPos(r.bottom + 360 > window.innerHeight && r.top > 360 ? { bottom: window.innerHeight - r.top + 4, right: window.innerWidth - r.right } : { top: r.bottom + 4, right: window.innerWidth - r.right });
        }}
        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      ><IconDotsVertical className="size-4" /></button>
      {pos && createPortal(
        <div
          data-conta-menu role="menu" style={pos}
          className={`fixed z-50 w-48 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md transition duration-150 ${shown ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`}
        >
          {isOwner && <>
            <button role="menuitem" className={item} onClick={() => { close(); onEdit(); }}><IconTag /> Editar apelido</button>
            <div role="separator" className={sep} />
          </>}
          <Link role="menuitem" className={item} href={`/campanhas?contas=${id}`} onClick={close}><IconFolder /> Ver Campanhas<IconArrowRight className="ml-auto" /></Link>
          <Link role="menuitem" className={item} href={`/contas/${id}/rejeitados`} onClick={close}><IconAlertCircle /> Ver anúncios rejeitados<IconArrowRight className="ml-auto" /></Link>
          <button role="menuitem" className={item} onClick={() => { close(); onDetails(); }}><IconChartBar /> Ver detalhes</button>
          <div role="separator" className={sep} />
          {canWrite && <>
            <button role="menuitem" className={item} onClick={() => { close(); onTest(); }}><IconTestPipe className="text-blue-500" /> Testar conta</button>
            <button role="menuitem" className={item} onClick={() => { close(); onWarmup(); }}><IconFlame className="text-warning" /> Aquecer conta</button>
          </>}
          <button role="menuitem" className={item} onClick={() => { close(); onSetup(); }}><IconShieldCheck className="text-success" /> Verificar setup</button>
          {isOwner && <>
            <div role="separator" className={sep} />
            <button role="menuitem" className={cn(item, "text-destructive hover:bg-destructive/10")} onClick={() => { close(); onCleanup(); }}><IconEraser className="text-destructive" /> Fazer limpeza</button>
            <div role="separator" className={sep} />
            <button role="menuitem" className={item} onClick={() => { close(); onSync(); }}><IconRefresh /> Sincronizar</button>
          </>}
        </div>,
        document.body,
      )}
    </>
  );
}
