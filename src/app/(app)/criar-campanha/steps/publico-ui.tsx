"use client";
import { Popover } from "@base-ui/react/popover";
import { Tooltip } from "@base-ui/react/tooltip";
import { Check, ChevronDown, ChevronUp, CircleHelp, Info as InfoIcon, Search, X, type LucideIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Found } from "../actions";

// peças do Público-Alvo no visual da referência: caixas, (i) brancos com seta, chaves, fichas e listas "+ Adicionar …"
export const neutra = "border-border bg-muted/50";
export const azul = "border-blue-800/30 bg-blue-950/20";
// botão "+ Adicionar …" de 28px (outline: fundo .06, borda .2, hover .1)
export const mini = "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border border-input bg-input/30 px-2.5 text-[12px] font-medium outline-none transition-colors hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-3";

// balão branco acima do alvo, seta de 10px, fade + zoom 95% + slide em 150 ms
export function Balao({ text, largo, children }: { text: ReactNode; largo?: boolean; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={0} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={6} className="z-[80]">
          <Tooltip.Popup className={cn("origin-[var(--transform-origin)] rounded-[8px] bg-foreground px-3 py-1.5 text-xs font-normal normal-case text-background transition-[opacity,scale,translate] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-1 data-[starting-style]:scale-95 data-[starting-style]:opacity-0", largo ? "max-w-[320px] leading-[19.5px]" : "max-w-[250px]")}>
            {text}
            <Tooltip.Arrow className="size-2.5 rotate-45 rounded-[2px] bg-foreground data-[side=top]:-bottom-1" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

// (i): info-circle 16px; `ajuda` = help-circle 14px num botão redondo de 24px; `span` quando já está dentro de um botão
export function Info({ text, ajuda, span }: { text: string; ajuda?: boolean; span?: boolean }) {
  if (ajuda) return <Balao largo text={text}><button type="button" aria-label={text} className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"><CircleHelp className="size-3.5" /></button></Balao>;
  if (span) return <Balao text={text}><span className="inline-flex cursor-help text-muted-foreground"><InfoIcon className="size-4" /></span></Balao>;
  return <Balao text={text}><button type="button" aria-label={text} className="inline-flex shrink-0 cursor-pointer rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"><InfoIcon className="size-4" /></button></Balao>;
}

// chave 32×18 (29×17 verde no Advantage+ público); desligada rgba(163,204,238,.16), bolinha de 14px em 150 ms
export function Chave({ on, onChange, label, verde }: { on: boolean; onChange: (v: boolean) => void; label: string; verde?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cn("inline-flex shrink-0 cursor-pointer items-center rounded-full border border-transparent outline-none transition-colors duration-150 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", verde ? "h-[17px] w-[29px]" : "h-[18px] w-8", on ? (verde ? "bg-green-400" : "bg-primary") : "bg-[rgba(163,204,238,0.16)]")}>
      <span className={cn("block size-3.5 rounded-full bg-white transition-transform duration-150", on ? (verde ? "translate-x-[13px]" : "translate-x-4") : "translate-x-0")} />
    </button>
  );
}

// caixa de seleção 16px, raio 6, azul com ✓ de 14px
export function Caixa({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <span className="relative inline-flex size-4 shrink-0">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer size-4 cursor-pointer appearance-none rounded-[6px] border border-input bg-input/30 outline-none transition-colors checked:border-primary checked:bg-primary focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
      <Check className="pointer-events-none absolute inset-0 m-auto size-3.5 text-white opacity-0 peer-checked:opacity-100" />
    </span>
  );
}

// a linha inteira é um botão de 44px sem borda (hover rgb(31,36,53)); a seta troca de ↑ para ↓, sem girar
export function Recolhivel({ title, icon: Icon, iconClassName, info, children }: { title: string; icon: LucideIcon; iconClassName?: string; info?: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const Seta = open ? ChevronUp : ChevronDown;
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50">
        <span className="flex items-center gap-2 text-[14px] font-semibold"><Icon className={cn("size-4", iconClassName)} />{title}{info && <Info span text={info} />}</span>
        <Seta className="size-4 shrink-0 text-muted-foreground" />
      </button>
      {open && <div className="space-y-3 pt-2">{children}</div>}
    </div>
  );
}

export const Titulo = ({ icon: Icon, iconClassName, className, children }: { icon?: LucideIcon; iconClassName?: string; className?: string; children: ReactNode }) => (
  <span className={cn("flex items-center gap-2 text-[14px] font-medium", className)}>{Icon && <Icon className={cn("size-4 text-primary", iconClassName)} />}{children}</span>
);

// fichas: a ficha inteira remove, sem corte no nome (22px; estica até a altura do botão ao lado). vermelha (locais, idiomas, públicos);
// azul (interesses); exclusao (interesse excluído); exclusaoLocal (local excluído)
export type Ficha = { k: string; l: string; icon?: ReactNode };
const TONS = {
  vermelha: "py-0.5 bg-[rgb(234,81,83)] font-medium text-white hover:bg-[rgba(234,81,83,0.2)] hover:text-[rgb(234,81,83)]",
  azul: "h-[22px] bg-blue-900/30 text-blue-300 hover:bg-[rgba(234,81,83,0.2)] hover:text-[rgb(234,81,83)]",
  exclusao: "h-[22px] bg-[rgba(234,81,83,0.6)] font-medium text-white",
  exclusaoLocal: "py-0.5 bg-[rgba(234,81,83,0.6)] font-medium text-white hover:bg-[rgba(234,81,83,0.8)]",
};
export function Fichas({ items, onRemove, tom = "vermelha", prefixo = "Remover", className }: { items: Ficha[]; onRemove: (k: string) => void; tom?: keyof typeof TONS; prefixo?: string; className?: string }) {
  if (!items.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {items.map((i) => (
        <button key={i.k} type="button" aria-label={`${prefixo} ${i.l}`} onClick={() => onRemove(i.k)} className={cn("inline-flex cursor-pointer items-center gap-1 rounded-full px-2 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50", TONS[tom])}>
          {i.icon}<span>{i.l}</span><X className="size-3 shrink-0" />
        </button>
      ))}
    </div>
  );
}

export type Opcao = { value: string; label: string; sub?: ReactNode; on?: boolean; icon?: ReactNode; f?: Found };
export type Grupo = { label?: string; items: Opcao[] };
type Busca = (q: string) => Promise<{ ok: true; results: Found[] } | { ok: false; error: string }>;

// "+ Adicionar …": lista flutuante 4px abaixo, alinhada à esquerda, busca já focada, ✓ à esquerda; escolher fecha (`manter`: continua aberta).
// `grupos` filtra no navegador; `run` busca na Meta (2+ letras, espera de 400 ms) e mostra "Buscando..."; item já escolhido fica apagado.
// O 1º item vem realçado; ↑ ↓ movem o realce e Enter escolhe
export function Escolher({ children, className, label, width, busca, grupos = [], run, mapa, resultados, aviso, vazio = "Nenhum resultado.", topo, negrito, manter, disabled, title, defaultOpen, onOpen, onPick, onClose }: {
  children: ReactNode; className: string; label?: string; width: number; busca: string;
  grupos?: Grupo[]; run?: Busca; mapa?: (f: Found) => Opcao; resultados?: string; aviso?: ReactNode; vazio?: string; topo?: ReactNode; negrito?: boolean; manter?: boolean;
  disabled?: boolean; title?: string; defaultOpen?: boolean; onOpen?: () => void; onPick: (o: Opcao) => void; onClose?: (escolheu: boolean) => void;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [q, setQ] = useState("");
  const [ativo, setAtivo] = useState(0);
  const [res, setRes] = useState<{ q: string; items?: Found[]; error?: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const termo = q.trim();
  const remoto = !!run && termo.length >= 2;
  const buscar = useEffectEvent(async (t: string) => {
    if (!run) return;
    const r = await run(t);
    setRes(r.ok ? { q: t, items: r.results } : { q: t, error: r.error });
  });
  useEffect(() => {
    if (termo.length < 2) return;
    const t = setTimeout(() => void buscar(termo), 400);
    return () => clearTimeout(t);
  }, [termo]);
  const pronto = res?.q === termo ? res : null; // resultado de outra busca não aparece
  const f = termo.toLowerCase();
  const curto = !!run && termo.length === 1; // 1 letra numa busca da Meta: só o aviso, como na referência
  const vis: Grupo[] = remoto
    ? pronto?.items?.length ? [{ label: resultados, items: pronto.items.map(mapa ?? ((x) => ({ value: x.key, label: x.name, sub: x.detail, f: x }))) }] : []
    : curto ? [] : grupos.map((g) => ({ ...g, items: g.items.filter((i) => !f || i.label.toLowerCase().includes(f)) })).filter((g) => g.items.length);
  const erro = remoto ? pronto?.error : undefined;
  const msg = remoto ? (!pronto ? "Buscando..." : erro ?? (vis.length ? null : vazio)) : vis.length ? null : run && termo.length < 2 ? "Digite pelo menos 2 caracteres" : vazio;
  const plano = vis.flatMap((g) => g.items);
  const fechar = (escolheu: boolean) => { setOpen(false); setQ(""); onClose?.(escolheu); };
  const escolher = (i: Opcao) => { if (i.on) return; onPick(i); if (!manter) fechar(true); };
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (plano.length) setAtivo((a) => (a + (e.key === "ArrowDown" ? 1 : plano.length - 1)) % plano.length); }
    else if (e.key === "Enter" && plano[ativo]) { e.preventDefault(); escolher(plano[ativo]); }
  };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { if (o) { setOpen(true); setAtivo(0); onOpen?.(); } else fechar(false); }}>
      <Popover.Trigger aria-label={label} disabled={disabled} title={title} className={className}>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-[70]">
          <Popover.Popup initialFocus={input} style={{ width }} className="max-w-[var(--available-width)] origin-[var(--transform-origin)] overflow-hidden rounded-[8px] border border-border bg-card text-sm text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {topo}
            <div className="flex h-9 items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 opacity-50" />
              <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setAtivo(0); }} onKeyDown={teclas} placeholder={busca} aria-label={busca} className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div className="max-h-[300px] overflow-y-auto p-1">
              {aviso && <div className="px-2 py-1.5 text-xs">{aviso}</div>}
              {msg && !(aviso && msg === vazio) && <p role={erro ? "alert" : "status"} className={cn("py-6 text-center text-sm", erro ? "text-destructive" : msg === vazio ? "text-foreground" : "text-muted-foreground")}>{msg}</p>}
              {vis.map((g, gi) => (
                <div key={g.label ?? gi} role="group" aria-label={g.label}>
                  {g.label && <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{g.label}</p>}
                  {g.items.map((i) => {
                    const idx = plano.indexOf(i);
                    return (
                    <button key={i.value} type="button" aria-pressed={!!i.on} disabled={i.on} onMouseMove={() => setAtivo(idx)} onClick={() => escolher(i)} className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-left outline-none focus-visible:bg-accent disabled:cursor-default disabled:opacity-50", idx === ativo && "bg-accent")}>
                      <Check className={cn("size-4 shrink-0", !i.on && "invisible")} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block", negrito ? "whitespace-normal font-medium" : "truncate")}>{i.label}</span>
                        {i.sub && <span className="block truncate text-xs text-muted-foreground">{i.sub}</span>}
                      </span>
                      {i.icon}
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
