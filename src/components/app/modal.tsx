"use client";
import { AlertCircle, Check, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ModalStep = { title: string; subtitle?: string };

const EXIT_MS = 150;
const FOCUSABLE = "a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])";

// keeps it mounted during the exit animation
function useMounted(open: boolean) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(t);
  }, [open]);
  return open || mounted;
}

/**
 * Dialog with a vertical stepper on the left (if `steps`) and content + footer on the right.
 * Without `steps` it becomes a simple dialog: [Cancelar] [final action].
 * `bare`: reference dialog without the header and footer rules (p-6, gap 16, title 18/600, buttons on the right).
 */
export function Modal({
  open, onClose, title, className, steps, step = 0, onBack, onNext, nextDisabled, finishLabel, onFinish, finishDisabled, finishVariant, busy, error, bare, cancelLabel = "Cancelar", hideCancel, alertDialog, footer, children,
}: {
  open: boolean; onClose: () => void; title: ReactNode; className?: string; steps?: ModalStep[]; step?: number; bare?: boolean; cancelLabel?: string;
  /** `bare`: without the Cancelar button (closes via X, Esc or outside click) */ hideCancel?: boolean;
  /** `bare`: reference confirmation (alertdialog without X, initial focus on Cancelar) */ alertDialog?: boolean;
  /** `bare`: content on the left of the footer, on the same line as the buttons */ footer?: ReactNode;
  /** "destructive": final action in solid red (delete), as in the reference */ finishVariant?: "destructive";
  onBack?: () => void; onNext?: () => void; nextDisabled?: boolean;
  finishLabel: string; onFinish: () => void; finishDisabled?: boolean; busy?: boolean; error?: string | null; children: ReactNode;
}) {
  const mounted = useMounted(open);
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const host = typeof document === "undefined" ? null : document.body; // never open on the server

  // initial focus on open (field with data-autofocus or the dialog itself); returns focus on close
  useEffect(() => {
    if (!open || !host) return;
    const before = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => (box.current?.querySelector<HTMLElement>("[data-autofocus]") ?? box.current)?.focus(), 0);
    document.body.style.overflow = "hidden";
    return () => { clearTimeout(t); document.body.style.overflow = ""; before?.focus?.(); };
  }, [open, host]);

  // after a submit the disabled buttons drop focus onto the body: return it to the dialog so Esc keeps closing it
  useEffect(() => {
    if (open && !busy && document.activeElement === document.body) box.current?.focus();
  }, [open, busy]);

  if (!mounted || !host) return null;
  const last = !steps || step >= steps.length - 1;
  const stepped = !!steps && step > 0;
  // read-only dialog (the final action only closes): "Cancelar" next to "Fechar" would do the same thing
  const readOnly = !steps && onFinish === onClose;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && !busy) { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab") return;
    const els = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (!els.length) return;
    const first = els[0], end = els[els.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); end.focus(); }
    else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first.focus(); }
  };

  const finishCls = finishVariant === "destructive" ? "bg-destructive text-white hover:bg-destructive/90" : undefined;
  const errorBox = error && <p role="alert" className={cn("flex items-start gap-2 rounded-[8px] border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive", !bare && "mx-6 mb-3")}><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</p>;

  return createPortal(
    <div className={cn("fixed inset-0 z-50 flex items-center justify-center p-4", open ? "animate-in fade-in-0 duration-200" : "animate-out fade-out-0 fill-mode-forwards duration-150")}>
      <div className="absolute inset-0 bg-black/50" onClick={() => !busy && onClose()} />
      <div
        ref={box} role={alertDialog ? "alertdialog" : "dialog"} aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown}
        className={cn("relative flex max-h-[90vh] w-full overflow-hidden border border-border bg-background shadow-lg outline-none", bare ? "rounded-[14px]" : "rounded-xl", className ?? "max-w-3xl", open ? "animate-in fade-in-0 zoom-in-95 duration-200" : "animate-out fade-out-0 zoom-out-95 duration-200")}
      >
        {bare ? (
          <div className="flex min-w-0 flex-1 flex-col gap-4 p-6">
            <h2 id={titleId} className="flex items-center gap-2 pr-6 text-lg font-semibold leading-none">{title}</h2>
            {/* -m-1 p-1: the 3px focus ring of w-full fields isn't clipped by the scroll container */}
            <div className="-m-1 min-h-0 overflow-y-auto p-1">{children}</div>
            {errorBox}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
              {footer && <div className="sm:mr-auto">{footer}</div>}
              {!readOnly && !hideCancel && <Button variant="outline" data-autofocus={alertDialog || undefined} onClick={onClose} disabled={busy}>{cancelLabel}</Button>}
              <Button onClick={onFinish} disabled={busy || finishDisabled} className={finishCls}>{busy ? "Aguarde..." : finishLabel}</Button>
            </div>
            {!alertDialog && <button type="button" aria-label="Fechar" onClick={onClose} disabled={busy} className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></button>}
          </div>
        ) : (<>
        {steps && (
          <ol className="hidden w-56 shrink-0 space-y-1 border-r border-foreground/8 bg-muted/20 p-5 sm:block">
            {steps.map((s, i) => (
              <li key={s.title} aria-current={i === step ? "step" : undefined} className={cn("flex gap-3 rounded-lg p-2 transition-colors", i === step && "bg-primary/10")}>
                <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border text-xs transition-colors", i < step ? "border-primary bg-primary text-primary-foreground" : i === step ? "border-primary text-primary" : "border-foreground/15 text-muted-foreground")}>
                  {i < step ? <Check className="size-3.5" /> : i + 1}
                </span>
                <span>
                  <span className={cn("block text-sm font-medium", i > step && "text-muted-foreground")}>{s.title}</span>
                  {s.subtitle && <span className="block text-xs text-muted-foreground">{s.subtitle}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-foreground/8 px-6 py-4">
            <h2 id={titleId} className="text-base font-semibold">{title}</h2>
            <button type="button" aria-label="Fechar" onClick={onClose} disabled={busy} className="rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></button>
          </div>
          <div key={step} className="animate-in fade-in-0 slide-in-from-right-2 flex-1 overflow-y-auto px-6 py-5 duration-200">{children}</div>
          {errorBox}
          <div className="flex items-center justify-between gap-2 border-t border-foreground/8 px-6 py-4">
            {stepped || !readOnly ? <Button variant="ghost" onClick={stepped ? onBack : onClose} disabled={busy}>{stepped ? "Voltar" : "Cancelar"}</Button> : <span />}
            {last
              ? <Button onClick={onFinish} disabled={busy || finishDisabled} className={finishCls}>{busy ? "Aguarde..." : finishLabel}</Button>
              : <Button onClick={onNext} disabled={nextDisabled}>Próximo</Button>}
          </div>
        </div>
        </>)}
      </div>
    </div>,
    host,
  );
}
