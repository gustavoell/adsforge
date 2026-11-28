"use client";
import { ArrowRight, ChevronDown, Headset, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

// botão flutuante e painel de atendimento da referência (em todas as telas, inclusive no assistente);
// também abre pelo botão "Contato" do topo (evento "ajuda:abrir"). Fecha só pelo botão ou por Minimizar.
// O AdsForge não tem chat: o cartão do painel leva à Central de Ajuda.
export function HelpBubble({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const abrir = () => setOpen(true);
    window.addEventListener("ajuda:abrir", abrir);
    return () => window.removeEventListener("ajuda:abrir", abrir);
  }, []);
  const nome = name.trim().split(/\s+/)[0];
  return (
    <>
      {open && (
        <div role="dialog" aria-label="Atendimento" className="animate-in fade-in-0 zoom-in-96 slide-in-from-bottom-4 fixed right-6 bottom-20 z-[60] flex h-[550px] max-h-[calc(100vh-130px)] w-[380px] max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-[18px] bg-[#0c1425] text-white shadow-[0_24px_60px_-12px_rgba(15,23,42,.28),0_0_0_1px_rgba(15,23,42,.06)] duration-250">
          <div className="h-[204px] shrink-0 bg-[#070c19] bg-[radial-gradient(90%_80%_at_100%_0%,rgba(24,119,242,.35),transparent_70%)] px-4 pt-4 pb-16">
            <div className="flex items-center justify-between">
              <Logo />
              <button type="button" aria-label="Minimizar chat" onClick={() => setOpen(false)} className="flex size-[34px] items-center justify-center rounded-[10px] text-white/80 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                <ChevronDown className="size-5" />
              </button>
            </div>
            <p className="mt-6 text-[26px] leading-tight font-semibold text-white/62">Olá{nome ? `, ${nome}` : ""}</p>
            <p className="text-[26px] leading-tight font-semibold">Como podemos ajudar?</p>
          </div>
          <div className="px-3.5 pb-3.5">
            <Link href="/ajuda" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-[14px] bg-[#111c30] px-4 py-3.5 transition-colors hover:bg-[#16243d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold">Central de Ajuda</span>
                <span className="block text-[13px] text-[#9bb0cc]">Artigos e tutoriais passo a passo</span>
              </span>
              <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[#3db8f5]/15 text-[#3db8f5]"><ArrowRight className="size-4" /></span>
            </Link>
          </div>
        </div>
      )}
      {/* o pulso (fab-pulse) vem do globals.css */}
      <button
        type="button" aria-label={open ? "Fechar chat" : "Abrir chat"} aria-expanded={open} onClick={() => setOpen(!open)}
        className={cn(
          "fixed right-6 bottom-6 z-[60] flex size-11 items-center justify-center rounded-full shadow-[0_8px_30px_rgba(0,0,0,.5)] transition-[scale,box-shadow] duration-200 ease-[cubic-bezier(.34,1.56,.64,1)] hover:scale-[1.08] hover:shadow-[0_12px_40px_rgba(0,0,0,.6)] active:scale-95",
          open ? "bg-[#ccdae8] text-[#0a1628]" : "animate-[fab-pulse_3s_ease-in-out_infinite] bg-[linear-gradient(135deg,#25d366,#1ebe5d)] text-white",
        )}
      >
        {open ? <X className="size-4" /> : <Headset className="size-7" />}
      </button>
    </>
  );
}
