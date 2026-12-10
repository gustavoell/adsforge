"use client";
import { Popover } from "@base-ui/react/popover";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { IconChevronDown, IconCopy, IconSearch } from "@/components/icons/tabler";
import { copyText } from "@/lib/copy";
import { cn } from "@/lib/utils";
import { popoverBox } from "../catalogo/column-filter";

// copy of the searchable popover from catalog-view.tsx (reference Profile and BM); it isn't exported there
const triggerClass = "inline-flex min-h-9 w-full items-center justify-between gap-2 rounded-[8px] border border-input bg-input/30 px-3 py-1.5 text-left text-sm shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const initials = (n: string) => n.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";

// reference copy-ID chip (copy of the one in catalog-view.tsx, so the whole Catalog screen isn't pulled into this one)
export function CopyIdChip({ id }: { id: string }) {
  return (
    <button
      type="button" aria-label={`Copiar ${id}`}
      // sits above the row click
      onClick={(e) => { e.stopPropagation(); void copyText(id).then((ok) => { if (!ok) toast(`Não deu para copiar aqui. Selecione e copie: ${id}`); }); }}
      className="inline-flex max-w-full min-w-0 cursor-pointer items-start gap-1 rounded bg-muted px-1.5 py-0.5 text-left font-mono text-xs hover:bg-primary/15 hover:text-primary"
    >
      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{id}</span><IconCopy className="size-3 shrink-0 opacity-60" />
    </button>
  );
}

export const Avatar = ({ name }: { name: string }) => <span className="grid size-5 shrink-0 place-items-center rounded-full border border-primary/20 bg-muted text-[10px] font-medium">{initials(name)}</span>;

export function SearchPicker({ aria, className, content, placeholder, searchAriaLabel, noResultsText, options, onSelect }: {
  aria: string; className: string; content: ReactNode; placeholder: string; searchAriaLabel: string; noResultsText: string;
  options: { id: string; searchText: string; content: ReactNode }[]; onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  // keyboard cursor like the reference cmdk: starts at the first item (not the chosen one) and follows the mouse
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const t = q.trim().toLowerCase();
  const filtered = options.filter((o) => !t || o.searchText.toLowerCase().includes(t));
  const choose = (id: string) => { setOpen(false); setQ(""); onSelect(id); };
  const moveTo = (i: number) => { setActive(i); listRef.current?.children[i]?.scrollIntoView({ block: "nearest" }); };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setActive(0); if (!o) setQ(""); }}>
      <Popover.Trigger role="combobox" aria-label={aria} className={cn(triggerClass, className)}>
        {content}<IconChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={inputRef} className={cn(popoverBox, "w-72 rounded-[8px] p-0")}>
            <div className="flex h-9 items-center gap-2 border-b px-3">
              <IconSearch className="size-4 shrink-0 opacity-50" />
              <input
                ref={inputRef} value={q} placeholder={placeholder} aria-label={searchAriaLabel}
                onChange={(e) => { setQ(e.target.value); setActive(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (filtered.length) moveTo(Math.min(Math.max(active + (e.key === "ArrowDown" ? 1 : -1), 0), filtered.length - 1)); }
                  else if (e.key === "Enter" && filtered[active]) { e.preventDefault(); choose(filtered[active].id); }
                }}
                className="h-10 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div ref={listRef} role="listbox" className="max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto">
              {!filtered.length ? <p className="py-6 text-center text-sm">{noResultsText}</p> : filtered.map((o, i) => (
                <button key={o.id} type="button" role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => choose(o.id)} className={cn("flex w-full cursor-default items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-sm outline-none focus-visible:bg-accent", i === active && "bg-accent text-accent-foreground")}>
                  {o.content}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
