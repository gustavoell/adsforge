"use client";
import { Popover } from "@base-ui/react/popover";
import { Tooltip } from "@base-ui/react/tooltip";
import { Check, Search } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { IconCheck, IconChevronDown, IconChevronUp, IconInfoCircle, IconX } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import type { Found } from "../actions";

// peças do Público-Alvo no visual da referência: caixas, (i) brancos com seta, chaves, fichas e listas "+ Adicionar …"
export const neutra = "border-border bg-muted/50";
export const azul = "border-blue-800/30 bg-blue-950/20";
// botão "+ Adicionar …" de 28px (outline sm: fundo .06, borda .2, hover .1 e texto branco, mesmo o azul/vermelho); no foco a borda não muda, só o anel;
// ícone com mr-1 como na referência, menos no botão só de ícone (px-0)
// ícones tabler (traço 2) cujo desenho já foi copiado da referência (help-circle igual ao do InfoTip de ui.tsx); lupa e ✓ da caixa seguem lucide, como na referência
export const tabler = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const Ajuda = ({ className }: { className?: string }) => <svg {...tabler} className={className}><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M12 16v.01" /><path d="M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483" /></svg>;
export const mini = "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] border border-input bg-input/30 px-2.5 text-xs font-medium shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:mr-1 [&_svg]:size-3 [&.px-0_svg]:mr-0";

// balão branco acima do alvo, seta de 10px, fade + zoom 95% + slide de 8px em 150 ms; distância da referência: (i) e Atualizar lista 10, (?) 16
export function Balao({ text, largo, offset = 10, className, children }: { text: ReactNode; largo?: boolean; offset?: number; className?: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={0} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={offset} className="z-[80]">
          <Tooltip.Popup className={cn("origin-[var(--transform-origin)] rounded-[8px] bg-foreground px-3 py-1.5 text-xs font-normal normal-case text-background transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0", largo ? "max-w-[320px] leading-[19.5px]" : "max-w-[250px]", className)}>
            {text}
            <Tooltip.Arrow className="size-2.5 rotate-45 rounded-[2px] bg-foreground data-[side=top]:-bottom-1" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

// (i): info-circle 16px, texto 14/20; `ajuda` = help-circle 14px num botão redondo de 24px que não aumenta a linha (-my-1);
// `rotulo` dá o nome "Ajuda sobre …"; `span` quando já está dentro de um botão; `className` vai para o balão (ex.: largura).
// O (?) tem cursor padrão e, no foco, anel ciano com 1px de folga branca, como na referência
export function Info({ text, ajuda, span, rotulo, className }: { text: string; ajuda?: boolean; span?: boolean; rotulo?: string; className?: string }) {
  if (ajuda) return <Balao largo offset={16} text={text}><button type="button" aria-label={rotulo ? `Ajuda sobre ${rotulo}` : text} className="-my-1 -mr-1 ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"><Ajuda className="size-3.5" /><span className="sr-only">{text}</span></button></Balao>;
  const balao = <p className="text-sm">{text}</p>;
  if (span) return <Balao className={className} text={balao}><span className="inline-flex cursor-help text-muted-foreground"><IconInfoCircle className="size-4" /></span></Balao>;
  return <Balao className={className} text={balao}><button type="button" aria-label={text} className="inline-flex shrink-0 cursor-pointer rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"><IconInfoCircle className="size-4" /></button></Balao>;
}

// chave 32×18,4 com bolinha de 16px (desligada rgba(163,204,238,.16)); o fundo troca na hora e só a bolinha anima (150 ms); a verde do Advantage+ público é a mesma em 90%
export function Chave({ on, onChange, label, verde }: { on: boolean; onChange: (v: boolean) => void; label: string; verde?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cn("inline-flex h-[1.15rem] w-8 shrink-0 cursor-pointer items-center rounded-full border border-transparent shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", verde && "scale-90", on ? (verde ? "bg-[#4ade80]" : "bg-primary") : "bg-[rgba(163,204,238,0.16)]")}>
      <span className={cn("block size-4 rounded-full bg-white transition-transform duration-150", on ? "translate-x-[14px]" : "translate-x-0")} />
    </button>
  );
}

// caixa de seleção 16px, raio 6, sombra xs, azul só com o ✓ lucide de 14px (desmarcada com foco: borda ciano); o input fica escondido porque o globals.css
// (fora de camada) forçaria raio 4 e um ✓ de fundo. Precisa estar dentro de um <label> (o clique no quadrado vem por ele)
export function Caixa({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <span className="relative inline-flex size-4 shrink-0">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("flex size-4 items-center justify-center rounded-[6px] border shadow-xs transition-[color,box-shadow] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50", checked ? "border-primary bg-primary" : "border-input bg-input/30 peer-focus-visible:border-ring")}>{checked && <Check className="size-3.5 text-white" />}</span>
    </span>
  );
}

// a linha inteira é um botão de 44px sem borda (hover rgb(31,36,53)); a seta troca de ↑ para ↓, sem girar; no foco só o contorno da base.
// `infoClassName` vai para o balão do (i) (Sugestões: max-w-[280px]); `className` troca o espaço do conteúdo (padrão space-y-3)
export function Recolhivel({ title, icon: Icon, iconClassName, info, infoClassName, className, children }: { title: string; icon: ComponentType<{ className?: string }>; iconClassName?: string; info?: string; infoClassName?: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const Seta = open ? IconChevronUp : IconChevronDown;
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 text-left transition-colors hover:bg-accent">
        <span className="flex items-center gap-2 text-sm font-semibold"><Icon className={cn("size-4", iconClassName)} />{title}{info && <Info span text={info} className={infoClassName} />}</span>
        <Seta className="size-4 shrink-0 text-muted-foreground" />
      </button>
      {open && <div className={cn("space-y-3 pt-2", className)}>{children}</div>}
    </div>
  );
}

export const Titulo = ({ icon: Icon, iconClassName, className, children }: { icon?: ComponentType<{ className?: string }>; iconClassName?: string; className?: string; children: ReactNode }) => (
  <span className={cn("flex items-center gap-2 text-sm font-medium", className)}>{Icon && <Icon className={cn("size-4 text-primary", iconClassName)} />}{children}</span>
);

// fichas: a ficha inteira remove, sem corte no nome (22px; estica até a altura do botão ao lado); foco com borda ciano, anel de 3px e contorno. vermelha (locais, idiomas, públicos);
// grupo (continente/grupo de países); azul (interesses); roxo (comportamentos); exclusao (interesse excluído); exclusaoLocal (local excluído)
export type Ficha = { k: string; l: string; icon?: ReactNode };
const TONS = {
  vermelha: "py-0.5 bg-[rgb(234,81,83)] font-medium text-white hover:bg-[rgba(234,81,83,0.2)] hover:text-[rgb(234,81,83)]",
  grupo: "py-0.5 bg-primary/90 font-medium text-white",
  azul: "h-[22px] bg-blue-900/30 text-blue-300 hover:bg-[rgba(234,81,83,0.2)] hover:text-[rgb(234,81,83)]",
  roxo: "h-[22px] bg-purple-900/30 text-purple-300 hover:bg-[rgba(234,81,83,0.2)] hover:text-[rgb(234,81,83)]",
  exclusao: "h-[22px] bg-[rgba(234,81,83,0.6)] font-medium text-white",
  exclusaoLocal: "py-0.5 bg-[rgba(234,81,83,0.6)] font-medium text-white hover:bg-[rgba(234,81,83,0.8)]",
};
export function Fichas({ items, onRemove, tom = "vermelha", prefixo = "Remover", className }: { items: Ficha[]; onRemove: (k: string) => void; tom?: keyof typeof TONS; prefixo?: string; className?: string }) {
  if (!items.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {items.map((i) => (
        <button key={i.k} type="button" aria-label={`${prefixo} ${i.l}`} onClick={() => onRemove(i.k)} className={cn("inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-transparent px-2 text-left text-xs transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", TONS[tom])}>
          {i.icon}<span>{i.l}</span><IconX className="size-3 shrink-0" />
        </button>
      ))}
    </div>
  );
}

export type Opcao = { value: string; label: string; sub?: ReactNode; on?: boolean; icon?: ReactNode; f?: Found };
export type Grupo = { label?: string; items: Opcao[] };
type Busca = (q: string) => Promise<{ ok: true; results: Found[] } | { ok: false; error: string }>;

// "+ Adicionar …": lista flutuante 4px abaixo, alinhada à esquerda, busca já focada (com `topo`, o foco vai à 1ª aba), ✓ cinza à esquerda;
// escolher fecha (`manter`: continua aberta). `grupos` filtra no navegador; `run` busca na Meta (2+ letras, espera de 300 ms): durante a
// espera fica a lista anterior (sem ela, o vazio) e, com a busca já pedida, "Buscando..."; item já escolhido fica apagado.
// O 1º item vem realçado; ↑ ↓ movem o realce e Enter escolhe. `chave`: trocar (ex.: a aba do `topo`) limpa a busca e os resultados
export function Escolher({ children, className, label, width, busca, grupos = [], run, mapa, resultados, aviso, vazio = "Nenhum resultado encontrado", topo, chave, negrito, manter, disabled, title, defaultOpen, onOpen, onPick, onClose }: {
  children: ReactNode; className: string; label?: string; width: number; busca: string;
  grupos?: Grupo[]; run?: Busca; mapa?: (f: Found) => Opcao; resultados?: string; aviso?: ReactNode; vazio?: string; topo?: ReactNode; chave?: string; negrito?: boolean; manter?: boolean;
  disabled?: boolean; title?: string; defaultOpen?: boolean; onOpen?: () => void; onPick: (o: Opcao) => void; onClose?: (escolheu: boolean) => void;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [q, setQ] = useState("");
  const [ativo, setAtivo] = useState(0);
  const [res, setRes] = useState<{ q: string; c?: string; items?: Found[]; error?: string } | null>(null);
  const [pedido, setPedido] = useState<string | null>(null); // termo cuja busca já saiu (passou a espera)
  const [chaveAntes, setChaveAntes] = useState(chave);
  if (chave !== chaveAntes) { setChaveAntes(chave); setQ(""); setRes(null); setPedido(null); setAtivo(0); }
  const input = useRef<HTMLInputElement>(null);
  const termo = q.trim();
  const remoto = !!run && termo.length >= 2;
  const buscar = useEffectEvent(async (t: string) => {
    if (!run) return;
    setPedido(t);
    const c = chave, r = await run(t);
    setRes(r.ok ? { q: t, c, items: r.results } : { q: t, c, error: r.error });
  });
  useEffect(() => {
    if (termo.length < 2) return;
    const t = setTimeout(() => void buscar(termo), 300);
    return () => clearTimeout(t);
  }, [termo]);
  const daAba = res?.c === chave ? res : null; // resultado de outra aba não aparece
  const pronto = daAba?.q === termo ? daAba : null;
  const lista = pronto ?? (pedido === termo ? null : daAba); // na espera, a lista da busca anterior
  const f = termo.toLowerCase();
  const curto = !!run && termo.length === 1; // 1 letra numa busca da Meta: só o aviso, como na referência
  const vis: Grupo[] = remoto
    ? lista?.items?.length ? [{ label: resultados, items: lista.items.map(mapa ?? ((x) => ({ value: x.key, label: x.name, sub: x.detail, f: x }))) }] : []
    : curto ? [] : grupos.map((g) => ({ ...g, items: g.items.filter((i) => !f || i.label.toLowerCase().includes(f)) })).filter((g) => g.items.length);
  const erro = remoto ? pronto?.error : undefined;
  const msg = remoto ? (!pronto && pedido === termo ? "Buscando..." : erro ?? (vis.length ? null : vazio)) : vis.length ? null : run && termo.length < 2 ? "Digite pelo menos 2 caracteres" : vazio;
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
          <Popover.Popup initialFocus={topo ? true : input} style={{ width }} className="max-w-[var(--available-width)] origin-[var(--transform-origin)] overflow-hidden rounded-[8px] border border-border bg-card text-sm text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {topo}
            <div className="flex h-9 items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 opacity-50" />
              <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setAtivo(0); }} onKeyDown={teclas} placeholder={busca} aria-label={busca} className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            {/* como o cmdk: p-1 em cada grupo (8px entre grupos), mensagem sem padding extra e barra fina */}
            <div className="max-h-[300px] overflow-y-auto [scrollbar-width:thin]">
              {aviso && <div className="p-1"><div className="px-2 py-1.5 text-xs">{aviso}</div></div>}
              {msg && !(aviso && msg === vazio) && <p role={erro ? "alert" : "status"} className={cn("py-6 text-center text-sm", erro ? "text-destructive" : msg === vazio ? "text-foreground" : "text-muted-foreground")}>{msg}</p>}
              {vis.map((g, gi) => (
                <div key={g.label ?? gi} role="group" aria-label={g.label} className="p-1">
                  {g.label && <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{g.label}</p>}
                  {g.items.map((i) => {
                    const idx = plano.indexOf(i);
                    return (
                    <button key={i.value} type="button" aria-pressed={!!i.on} disabled={i.on} onMouseMove={() => setAtivo(idx)} onClick={() => escolher(i)} className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-left outline-none focus-visible:bg-accent disabled:cursor-default disabled:opacity-50", idx === ativo && "bg-accent")}>
                      <IconCheck className={cn("mr-2 size-4 shrink-0 text-muted-foreground", !i.on && "invisible")} />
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
