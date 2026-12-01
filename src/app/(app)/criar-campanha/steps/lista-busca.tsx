"use client";
import { Popover } from "@base-ui/react/popover";
import { Check, Search } from "lucide-react";
import { IconChevronDown } from "@/components/icons/tabler";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type ItemBusca = { value: string; label: string; sub?: string };
// `fixo`: o grupo não filtra pela busca e os itens vêm em 14/500 ("Compra (padrão)" da referência); grupo vazio continua na lista (bloco de 8px, como na referência)
export type GrupoBusca = { label?: string; items: ItemBusca[]; fixo?: boolean };

// gatilho de largura total + lista flutuante com busca, alinhada à direita do gatilho (pixel e evento de conversão, como na referência).
// `iconVazio`: o gatilho mostra o ícone também com o valor vazio (o padrão do evento); na lista o item vazio nunca tem ícone
export function ListaBusca({ value, onChange, grupos, placeholder, busca, label, icon: Icon, iconClass, iconVazio, width = 300, vazio = "Nenhum resultado.", checkClass }: {
  value: string; onChange: (v: string) => void; grupos: GrupoBusca[]; placeholder: string; busca: string; label: string;
  icon?: React.ComponentType<{ className?: string }>; iconClass?: string; iconVazio?: boolean; width?: number; vazio?: string; checkClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(""); // como na referência, a busca continua ao fechar e reabrir
  const [ativo, setAtivo] = useState(0); // item realçado (mouse e setas); o 1º já vem realçado
  const sel = grupos.flatMap((g) => g.items).find((i) => i.value === value);
  const f = q.trim().toLowerCase();
  const vis = grupos.map((g) => ({ ...g, items: g.fixo ? g.items : g.items.filter((i) => !f || `${i.label} ${i.sub ?? ""}`.toLowerCase().includes(f)) }));
  const flat = vis.flatMap((g) => g.items);
  const fechar = (o: boolean) => { setOpen(o); if (o) setAtivo(0); };
  const escolher = (v: string) => { onChange(v); fechar(false); };
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (flat.length) setAtivo((a) => (a + (e.key === "ArrowDown" ? 1 : flat.length - 1)) % flat.length); }
    else if (e.key === "Enter" && flat[ativo]) { e.preventDefault(); escolher(flat[ativo].value); }
  };
  return (
    <Popover.Root open={open} onOpenChange={fechar}>
      {/* gatilho que cresce com nome longo (quebra a linha); valor vazio (até o padrão do evento) = texto cinza, branco no hover; a borda não muda aberto nem no foco e o fundo do hover troca na hora */}
      <Popover.Trigger role="combobox" aria-label={label} className={cn("flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-[8px] border border-input bg-input/30 px-3 py-1.5 text-left text-sm font-medium shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50", !value && "text-muted-foreground")}>
        {sel && Icon && (sel.value || iconVazio) && <Icon className={cn("size-3.5 shrink-0", iconClass)} />}
        <span className="min-w-0 flex-1 break-words">{sel?.label ?? (value || placeholder)}</span>
        <IconChevronDown className="size-3.5 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={4} className="z-[70]">
          <Popover.Popup style={{ width }} className="max-w-[var(--available-width)] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card text-sm text-card-foreground shadow-md outline-none transition-[opacity,scale] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {/* linha de 36px com o campo de 40px transbordando, como na referência */}
            <div className="flex h-9 items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 opacity-50" />
              <input value={q} onChange={(e) => { setQ(e.target.value); setAtivo(0); }} onKeyDown={teclas} placeholder={busca} aria-label={busca} className="h-10 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            {/* cada grupo é um bloco com p-1 (8px entre grupos) */}
            <div className="max-h-[300px] overflow-y-auto [scrollbar-width:thin]">
              {!flat.length && <p className="py-6 text-center text-sm text-foreground">{vazio}</p>}
              {vis.map((g, gi) => (
                <div key={g.label ?? gi} role="group" aria-label={g.label} className="p-1">
                  {g.label && <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{g.label}</p>}
                  {g.items.map((i) => {
                    const idx = flat.indexOf(i);
                    return (
                    <button key={i.value} type="button" aria-current={i.value === value || undefined} onMouseMove={() => setAtivo(idx)} onClick={() => escolher(i.value)} className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-left outline-none focus-visible:bg-accent", g.fixo && "font-medium", idx === ativo && "bg-accent")}>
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
