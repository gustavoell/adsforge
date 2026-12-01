"use client";
import { Popover } from "@base-ui/react/popover";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { IconChevronDown, IconCopy, IconSearch } from "@/components/icons/tabler";
import { copyText } from "@/lib/copy";
import { cn } from "@/lib/utils";
import { caixa } from "../catalogo/coluna-filtro";

// cópia do popover com busca de catalogo-view.tsx (Perfil e BM da referência); lá não é exportado
const gatilho = "inline-flex min-h-9 w-full items-center justify-between gap-2 rounded-[8px] border border-input bg-input/30 px-3 py-1.5 text-left text-sm shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const iniciais = (n: string) => n.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";

// chip de copiar ID da referência (cópia do de catalogo-view.tsx, para não puxar a tela de Catálogo inteira para esta)
export function CopiarId({ id }: { id: string }) {
  return (
    <button
      type="button" aria-label={`Copiar ${id}`}
      // fica sobre o clique da linha
      onClick={(e) => { e.stopPropagation(); void copyText(id).then((ok) => { if (!ok) toast(`Não deu para copiar aqui. Selecione e copie: ${id}`); }); }}
      className="inline-flex max-w-full min-w-0 cursor-pointer items-start gap-1 rounded bg-muted px-1.5 py-0.5 text-left font-mono text-xs hover:bg-primary/15 hover:text-primary"
    >
      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{id}</span><IconCopy className="size-3 shrink-0 opacity-60" />
    </button>
  );
}

export const Avatar = ({ nome }: { nome: string }) => <span className="grid size-5 shrink-0 place-items-center rounded-full border border-primary/20 bg-muted text-[10px] font-medium">{iniciais(nome)}</span>;

export function Escolha({ aria, className, conteudo, placeholder, buscaAria, semResultado, opcoes, onEscolher }: {
  aria: string; className: string; conteudo: ReactNode; placeholder: string; buscaAria: string; semResultado: string;
  opcoes: { id: string; busca: string; conteudo: ReactNode }[]; onEscolher: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  // cursor de teclado como o cmdk da referência: começa no primeiro item (não no escolhido) e segue o mouse
  const [ativo, setAtivo] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  const caixaLista = useRef<HTMLDivElement>(null);
  const t = q.trim().toLowerCase();
  const lista = opcoes.filter((o) => !t || o.busca.toLowerCase().includes(t));
  const escolher = (id: string) => { setOpen(false); setQ(""); onEscolher(id); };
  const mover = (i: number) => { setAtivo(i); caixaLista.current?.children[i]?.scrollIntoView({ block: "nearest" }); };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setAtivo(0); if (!o) setQ(""); }}>
      <Popover.Trigger role="combobox" aria-label={aria} className={cn(gatilho, className)}>
        {conteudo}<IconChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={campo} className={cn(caixa, "w-72 rounded-[8px] p-0")}>
            <div className="flex h-9 items-center gap-2 border-b px-3">
              <IconSearch className="size-4 shrink-0 opacity-50" />
              <input
                ref={campo} value={q} placeholder={placeholder} aria-label={buscaAria}
                onChange={(e) => { setQ(e.target.value); setAtivo(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (lista.length) mover(Math.min(Math.max(ativo + (e.key === "ArrowDown" ? 1 : -1), 0), lista.length - 1)); }
                  else if (e.key === "Enter" && lista[ativo]) { e.preventDefault(); escolher(lista[ativo].id); }
                }}
                className="h-10 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div ref={caixaLista} role="listbox" className="max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto">
              {!lista.length ? <p className="py-6 text-center text-sm">{semResultado}</p> : lista.map((o, i) => (
                <button key={o.id} type="button" role="option" aria-selected={i === ativo} onMouseEnter={() => setAtivo(i)} onClick={() => escolher(o.id)} className={cn("flex w-full cursor-default items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-sm outline-none focus-visible:bg-accent", i === ativo && "bg-accent text-accent-foreground")}>
                  {o.conteudo}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
