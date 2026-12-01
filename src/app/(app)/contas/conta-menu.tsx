"use client";
import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconAlertCircle, IconArrowRight, IconChartBar, IconFolder, IconRefresh, IconTag } from "@/components/icons/tabler";
import { IconDotsVertical } from "@/components/icons/tabler-campanhas";
import { IconShieldCheck } from "@/components/icons/tabler-conexoes";
import { IconEraser, IconFlame, IconTestPipe } from "@/components/icons/tabler-contas";
import { INDISPONIVEL } from "@/components/indisponivel";
import { cn } from "@/lib/utils";
import { copyText } from "@/lib/copy";

// medidas do menu da referência: w-48, item 32px (px-2 py-1.5; "Ver anúncios rejeitados" quebra em 2 linhas), ícone da frente size-4 com mr-2, seta ml-auto nos links, separador -mx-1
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
        {done ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
      </button>
    </span>
  );
}

export function ContaMenu({ id, dono, onEdit, onDetails, onSetup, onLimpeza, onSync }: {
  id: string; dono: boolean; onEdit: () => void; onDetails: () => void; onSetup: () => void; onLimpeza: () => void; onSync: () => void;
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
    // o foco no botão (coluna presa à direita) rola a tabela para o lado sem mover o botão: só fecha se o botão saiu do lugar
    const r0 = btn.current?.getBoundingClientRect();
    const scroll = () => { const r = btn.current?.getBoundingClientRect(); if (!r || !r0 || Math.abs(r.top - r0.top) > 1 || Math.abs(r.right - r0.right) > 1) close(); };
    window.addEventListener("scroll", scroll, true); window.addEventListener("resize", close);
    return () => { cancelAnimationFrame(t); document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); window.removeEventListener("scroll", scroll, true); window.removeEventListener("resize", close); };
  }, [pos]);

  const close = () => { setShown(false); setPos(null); };
  // Testar e Aquecer: só visual (servem para driblar a Meta); não fazem nada e não fecham o menu. Sem selo: no w-48 da referência ele não cabe; fica a dica
  const indisponivel = (icone: ReactNode, label: string) => (
    <div role="menuitem" aria-disabled="true" title={INDISPONIVEL} className={cn(item, "cursor-not-allowed opacity-50 hover:bg-transparent")}>{icone}{label}</div>
  );

  return (
    <>
      <button
        ref={btn} type="button" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={!!pos}
        onClick={() => { if (pos) return close(); const r = btn.current!.getBoundingClientRect();
          // ~354px de menu: sem espaço embaixo, abre para cima
          setPos(r.bottom + 360 > window.innerHeight && r.top > 360 ? { bottom: window.innerHeight - r.top + 4, right: window.innerWidth - r.right } : { top: r.bottom + 4, right: window.innerWidth - r.right });
        }}
        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      ><IconDotsVertical className="size-4" /></button>
      {pos && createPortal(
        <div
          data-conta-menu role="menu" style={pos}
          className={`fixed z-50 w-48 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md transition duration-150 ${shown ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`}
        >
          {dono && <>
            <button role="menuitem" className={item} onClick={() => { close(); onEdit(); }}><IconTag /> Editar apelido</button>
            <div role="separator" className={sep} />
          </>}
          <Link role="menuitem" className={item} href={`/campanhas?contas=${id}`} onClick={close}><IconFolder /> Ver Campanhas<IconArrowRight className="ml-auto" /></Link>
          <Link role="menuitem" className={item} href={`/contas/${id}/rejeitados`} onClick={close}><IconAlertCircle /> Ver anúncios rejeitados<IconArrowRight className="ml-auto" /></Link>
          <button role="menuitem" className={item} onClick={() => { close(); onDetails(); }}><IconChartBar /> Ver detalhes</button>
          <div role="separator" className={sep} />
          {indisponivel(<IconTestPipe className="text-blue-500" />, "Testar conta")}
          {indisponivel(<IconFlame className="text-amber-500" />, "Aquecer conta")}
          <button role="menuitem" className={item} onClick={() => { close(); onSetup(); }}><IconShieldCheck className="text-emerald-500" /> Verificar setup</button>
          {dono && <>
            <div role="separator" className={sep} />
            <button role="menuitem" className={cn(item, "text-destructive hover:bg-destructive/10")} onClick={() => { close(); onLimpeza(); }}><IconEraser className="text-destructive" /> Fazer limpeza</button>
            <div role="separator" className={sep} />
            <button role="menuitem" className={item} onClick={() => { close(); onSync(); }}><IconRefresh /> Sincronizar</button>
          </>}
        </div>,
        document.body,
      )}
    </>
  );
}
