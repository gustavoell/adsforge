"use client";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { IconHeadsetChat } from "@/components/icons/tabler";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

// As in the reference, the button drags to any corner (button 24px from the edges, panel at 80px, 0.4s to the corner).
export type Corner = "bottom-right" | "bottom-left" | "top-right" | "top-left";
// on mobile (<768px) the bottom corners move up above the bottom bar
const BUTTON_POSITION: Record<Corner, string> = { "bottom-right": "right-4 bottom-24 md:right-6 md:bottom-6", "bottom-left": "left-4 bottom-24 md:left-6 md:bottom-6", "top-right": "right-6 top-6", "top-left": "left-6 top-6" };
const PANEL_POSITION: Record<Corner, string> = { "bottom-right": "right-4 bottom-40 md:right-6 md:bottom-20", "bottom-left": "left-4 bottom-40 md:left-6 md:bottom-20", "top-right": "right-6 top-20", "top-left": "left-6 top-20" };
const STORAGE_KEY = "adsforge:ajuda-canto";

export function nearestCorner(x: number, y: number, width: number, height: number): Corner {
  return `${y < height / 2 ? "top" : "bottom"}-${x < width / 2 ? "left" : "right"}` as Corner;
}

// reference floating button and support panel (on every screen, including the wizard);
// also opens via the top "Contato" button ("ajuda:abrir" event). Closes only via the button or Minimizar.
// AdsForge has no chat: the panel card leads to the Help Center.
export function HelpBubble({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const [corner, setCorner] = useState<Corner>("bottom-right");
  // `moved` separates a drag from a click (5px threshold); `dragged` swallows the click that comes right after release
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
    if (saved && saved in BUTTON_POSITION) setCorner(saved as Corner);
  }, []);
  useEffect(() => {
    const openPanel = () => setOpen(true);
    window.addEventListener("ajuda:abrir", openPanel);
    return () => window.removeEventListener("ajuda:abrir", openPanel);
  }, []);
  const firstName = name.trim().split(/\s+/)[0];

  const onDragMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const a = drag.current;
    if (!a) return;
    const dx = e.clientX - a.x, dy = e.clientY - a.y;
    if (!a.moved && Math.hypot(dx, dy) < 5) return;
    a.moved = true;
    e.currentTarget.style.transition = "none";
    e.currentTarget.style.translate = `${dx}px ${dy}px`;
  };
  const onDragEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const a = drag.current;
    drag.current = null;
    if (!a?.moved) return;
    dragged.current = true;
    const el = e.currentTarget;
    const before = el.getBoundingClientRect();
    const next = nearestCorner(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    el.style.translate = "";
    flushSync(() => setCorner(next));
    localStorage.setItem(STORAGE_KEY, next);
    // starts from where it was dropped and slides to the new corner
    const after = el.getBoundingClientRect();
    el.style.translate = `${before.left - after.left}px ${before.top - after.top}px`;
    el.getBoundingClientRect();
    el.style.transition = "translate .4s ease";
    el.style.translate = "";
    setTimeout(() => { el.style.transition = ""; }, 400);
  };

  return (
    <>
      {open && (
        <div role="dialog" aria-label="Atendimento" className={cn("animate-in fade-in-0 zoom-in-96 slide-in-from-bottom-4 fixed z-[60] flex h-[550px] max-h-[calc(100vh-130px)] w-[380px] max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-[18px] bg-[#0f1927] text-white shadow-[0_24px_60px_-12px_rgba(15,23,42,.28),0_0_0_1px_rgba(15,23,42,.06)] duration-250", PANEL_POSITION[corner])}>
          <div className="h-[204px] shrink-0 bg-[#070c19] bg-[radial-gradient(120%_90%_at_100%_0%,rgba(61,184,245,.3)_0%,rgba(61,184,245,0)_60%),radial-gradient(80%_70%_at_0%_100%,rgba(37,211,102,.12)_0%,rgba(37,211,102,0)_70%)] px-4 pt-4 pb-16">
            <div className="flex items-center justify-between">
              <Logo />
              <button type="button" aria-label="Minimizar chat" onClick={() => setOpen(false)} className="flex size-[34px] items-center justify-center rounded-[10px] text-white/[.78] transition-colors duration-200 hover:bg-foreground/[.12] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                <ChevronDown className="size-5" />
              </button>
            </div>
            <p className="mt-[30px] text-[26px] leading-[1.15] font-semibold tracking-[-0.02em] text-white/62">Olá{firstName ? `, ${firstName}` : ""}</p>
            <p className="text-[26px] leading-[1.15] font-semibold tracking-[-0.02em]">Como podemos ajudar?</p>
          </div>
          {/* the card rises 44px over the header, as in the reference */}
          <div className="-mt-11 flex flex-1 flex-col gap-2.5 px-3.5 pb-3.5">
            <Link href="/ajuda" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-[14px] bg-[#111c30] px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.3),0_0_0_1px_rgba(255,255,255,.07)] transition-shadow duration-200 hover:shadow-[0_4px_12px_rgba(0,0,0,.4),0_0_0_1px_rgba(255,255,255,.07)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="block text-[14.5px] font-semibold">Central de Ajuda</span>
                <span className="block text-[13px] text-[#9bb0cc]">Artigos e tutoriais passo a passo</span>
              </span>
              <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[#3db8f5] text-white"><ArrowRight className="size-[18px]" /></span>
            </Link>
          </div>
        </div>
      )}
      {/* the pulse (fab-pulse) comes from globals.css; touch-none so dragging by touch doesn't turn into scrolling */}
      <button
        type="button" aria-label={open ? "Fechar chat" : "Abrir chat"} aria-expanded={open}
        onClick={() => { if (dragged.current) { dragged.current = false; return; } setOpen(!open); }}
        onPointerDown={(e) => { if (e.button !== 0) return; dragged.current = false; drag.current = { x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        className={cn(
          "fixed z-[60] flex size-11 cursor-grab touch-none items-center justify-center rounded-full shadow-[0_8px_30px_rgba(0,0,0,.5)] transition-[scale,box-shadow] duration-200 ease-[cubic-bezier(.34,1.56,.64,1)] select-none hover:scale-[1.08] hover:shadow-[0_12px_40px_rgba(0,0,0,.6)] active:scale-95",
          BUTTON_POSITION[corner],
          open ? "bg-[#ccdae8] text-[#0a1628] hover:bg-[#b8ccdf]" : "animate-[fab-pulse_3s_ease-in-out_infinite] bg-[linear-gradient(135deg,#25d366,#1ebe5d)] text-white",
        )}
      >
        {open ? <X className="size-4" /> : <IconHeadsetChat className="size-[29px]" />}
      </button>
    </>
  );
}
