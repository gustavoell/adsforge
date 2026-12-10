"use client";
import { Popover } from "@base-ui/react/popover";
import { Check, Search } from "lucide-react";
import { IconChevronDown } from "@/components/icons/tabler";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type SearchItem = { value: string; label: string; sub?: string };
// `pinned`: the group isn't filtered by the search and its items come in 14/500 ("Compra (padrão)" from the reference); an empty group stays in the list (8px block, like the reference)
export type SearchGroup = { label?: string; items: SearchItem[]; pinned?: boolean };

// full-width trigger + floating list with search, aligned to the trigger's right (pixel and conversion event, like the reference).
// `iconWhenEmpty`: the trigger also shows the icon with an empty value (the event's default); in the list the empty item never has an icon
export function SearchList({ value, onChange, groups, placeholder, searchPlaceholder, label, icon: Icon, iconClass, iconWhenEmpty, width = 300, emptyText = "Nenhum resultado.", checkClass }: {
  value: string; onChange: (v: string) => void; groups: SearchGroup[]; placeholder: string; searchPlaceholder: string; label: string;
  icon?: React.ComponentType<{ className?: string }>; iconClass?: string; iconWhenEmpty?: boolean; width?: number; emptyText?: string; checkClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(""); // like the reference, the search persists when closing and reopening
  const [active, setActive] = useState(0); // highlighted item (mouse and arrows); the 1st comes highlighted
  const sel = groups.flatMap((g) => g.items).find((i) => i.value === value);
  const f = q.trim().toLowerCase();
  const vis = groups.map((g) => ({ ...g, items: g.pinned ? g.items : g.items.filter((i) => !f || `${i.label} ${i.sub ?? ""}`.toLowerCase().includes(f)) }));
  const flat = vis.flatMap((g) => g.items);
  const onOpenChange = (o: boolean) => { setOpen(o); if (o) setActive(0); };
  const choose = (v: string) => { onChange(v); onOpenChange(false); };
  const onKeys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (flat.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : flat.length - 1)) % flat.length); }
    else if (e.key === "Enter" && flat[active]) { e.preventDefault(); choose(flat[active].value); }
  };
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      {/* trigger that grows with a long name (wraps the line); empty value (even the event's default) = gray text, white on hover; the border doesn't change when open or focused and the hover background switches instantly */}
      <Popover.Trigger role="combobox" aria-label={label} className={cn("flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-[8px] border border-input bg-input/30 px-3 py-1.5 text-left text-sm font-medium shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50", !value && "text-muted-foreground")}>
        {sel && Icon && (sel.value || iconWhenEmpty) && <Icon className={cn("size-3.5 shrink-0", iconClass)} />}
        <span className="min-w-0 flex-1 break-words">{sel?.label ?? (value || placeholder)}</span>
        <IconChevronDown className="size-3.5 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={4} className="z-[70]">
          <Popover.Popup style={{ width }} className="max-w-[var(--available-width)] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card text-sm text-card-foreground shadow-md outline-none transition-[opacity,scale] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {/* 36px row with the 40px field overflowing, like the reference */}
            <div className="flex h-9 items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 opacity-50" />
              <input value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKeys} placeholder={searchPlaceholder} aria-label={searchPlaceholder} className="h-10 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            {/* each group is a block with p-1 (8px between groups) */}
            <div className="max-h-[300px] overflow-y-auto [scrollbar-width:thin]">
              {!flat.length && <p className="py-6 text-center text-sm text-foreground">{emptyText}</p>}
              {vis.map((g, gi) => (
                <div key={g.label ?? gi} role="group" aria-label={g.label} className="p-1">
                  {g.label && <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{g.label}</p>}
                  {g.items.map((i) => {
                    const idx = flat.indexOf(i);
                    return (
                    <button key={i.value} type="button" aria-current={i.value === value || undefined} onMouseMove={() => setActive(idx)} onClick={() => choose(i.value)} className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-left outline-none focus-visible:bg-accent", g.pinned && "font-medium", idx === active && "bg-accent")}>
                      {Icon && !!i.value && <Icon className={cn("size-4 shrink-0", iconClass)} />}
                      <span className="min-w-0 flex-1">
                        <span className="block break-words">{i.label}</span>
                        {i.sub && <span className="block truncate font-mono text-[10px] text-muted-foreground">{i.sub}</span>}
                      </span>
                      {i.value === value && <Check className={cn("size-3.5 shrink-0 text-muted-foreground", checkClass)} />}
                    </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
