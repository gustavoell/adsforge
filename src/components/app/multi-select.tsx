"use client";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export type Option = { id: string; name: string };

// Dropdown list with checkboxes; empty = none (the caller decides whether that means "all")
export function MultiSelect({ label, options, value, onChange, emptyLabel }: {
  label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; emptyLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panel = useId();
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div ref={ref} className="relative">
      {/* minimum width of "Escolher contas": when checking, the (right-aligned) button doesn't shrink and the open panel doesn't jump */}
      <Button type="button" variant="outline" className="min-w-40 justify-between" aria-expanded={open} aria-controls={panel} aria-label={label} onClick={() => setOpen(!open)}>
        {value.length ? `${label} (${value.length})` : emptyLabel ?? label} <ChevronDown />
      </Button>
      {open && (
        <div id={panel} className="animate-in fade-in-0 zoom-in-95 absolute left-0 z-20 mt-1 max-h-72 w-64 overflow-y-auto rounded-xl border border-foreground/10 bg-popover p-2 text-popover-foreground shadow-lg duration-150">
          <div className="mb-1 flex justify-between px-2 text-xs">
            <button type="button" className="text-primary hover:underline" onClick={() => onChange(options.map((o) => o.id))}>Todas</button>
            <button type="button" className="text-muted-foreground hover:underline" onClick={() => onChange([])}>Limpar</button>
          </div>
          {options.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted">
              <input type="checkbox" checked={value.includes(o.id)} onChange={() => toggle(o.id)} />
              <span className="truncate">{o.name}</span>
            </label>
          ))}
          {!options.length && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nenhuma conta disponível.</p>}
        </div>
      )}
    </div>
  );
}
