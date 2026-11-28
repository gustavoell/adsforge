"use client";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, Search, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type ItemBusca = { value: string; label: string; sub?: string };
// `fixo`: o grupo não filtra pela busca e o título aparece mesmo vazio (evento de conversão da referência)
export type GrupoBusca = { label?: string; items: ItemBusca[]; fixo?: boolean };

// gatilho de largura total + lista flutuante com busca, alinhada à direita do gatilho (pixel e evento de conversão, como na referência)
export function ListaBusca({ value, onChange, grupos, placeholder, busca, label, icon: Icon, iconClass, iconVazio, width = 300, vazio = "Nenhum resultado.", checkClass }: {
  value: string; onChange: (v: string) => void; grupos: GrupoBusca[]; placeholder: string; busca: string; label: string;
  icon?: LucideIcon; iconClass?: string; iconVazio?: boolean; width?: number; vazio?: string; checkClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(""); // como na referência, a busca continua ao fechar e reabrir
  const [ativo, setAtivo] = useState(0); // item realçado (mouse e setas); o 1º já vem realçado
  const sel = grupos.flatMap((g) => g.items).find((i) => i.value === value);
  const f = q.trim().toLowerCase();
  const vis = grupos.map((g) => ({ ...g, items: g.fixo ? g.items : g.items.filter((i) => !f || `${i.label} ${i.sub ?? ""}`.toLowerCase().includes(f)) })).filter((g) => g.items.length || (g.fixo && g.label));
  const flat = vis.flatMap((g) => g.items);
  const comIcone = (v: string) => Icon && (v || iconVazio);
  const fechar = (o: boolean) => { setOpen(o); if (o) setAtivo(0); };
  const escolher = (v: string) => { onChange(v); fechar(false); };
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (flat.length) setAtivo((a) => (a + (e.key === "ArrowDown" ? 1 : flat.length - 1)) % flat.length); }
    else if (e.key === "Enter" && flat[ativo]) { e.preventDefault(); escolher(flat[ativo].value); }
  };
  return (
    <Popover.Root open={open} onOpenChange={fechar}>
      <Popover.Trigger aria-label={label} className={cn("flex h-9 w-full cursor-pointer items-center gap-2 rounded-[8px] border border-input px-3 text-left text-sm font-medium outline-none transition-colors hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[popup-open]:border-ring", sel ? "bg-input/30" : "bg-input/50")}>
        {sel && Icon && comIcone(sel.value) && <Icon className={cn("size-4 shrink-0", iconClass)} />}
        <span className="min-w-0 flex-1 truncate">{sel?.label ?? (value || placeholder)}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={4} className="z-[70]">
          <Popover.Popup style={{ width }} className="max-w-[var(--available-width)] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card text-sm text-card-foreground shadow-md outline-none transition-[opacity,scale] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 opacity-50" />
              <input value={q} onChange={(e) => { setQ(e.target.value); setAtivo(0); }} onKeyDown={teclas} placeholder={busca} aria-label={busca} className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div className="max-h-72 overflow-y-auto p-1">
              {!vis.length && <p className="py-6 text-center text-sm text-foreground">{vazio}</p>}
              {vis.map((g, gi) => (
                <div key={g.label ?? gi} role="group" aria-label={g.label}>
                  {g.label && <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">{g.label}</p>}
                  {g.items.map((i) => {
                    const idx = flat.indexOf(i);
                    return (
                    <button key={i.value} type="button" aria-current={i.value === value || undefined} onMouseMove={() => setAtivo(idx)} onClick={() => escolher(i.value)} className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-left outline-none focus-visible:bg-accent", idx === ativo && "bg-accent")}>
                      {Icon && comIcone(i.value) && <Icon className={cn("size-4 shrink-0", iconClass)} />}
                      <span className="min-w-0 flex-1">
                        <span className="block break-words">{i.label}</span>
                        {i.sub && <span className="block truncate font-mono text-[10px] text-muted-foreground">{i.sub}</span>}
                      </span>
                      {i.value === value && <Check className={cn("size-4 shrink-0 text-muted-foreground", checkClass)} />}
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
