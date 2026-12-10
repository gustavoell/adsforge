"use client";
import { Popover } from "@base-ui/react/popover";
import { Tooltip } from "@base-ui/react/tooltip";
import { Check, Search } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { IconCheck, IconChevronDown, IconChevronUp, IconInfoCircle, IconX } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import type { Found } from "../actions";

// Target Audience pieces in the reference's look: boxes, white (i) with arrow, switches, chips and "+ Adicionar …" lists
export const neutral = "border-border bg-muted/50";
export const blue = "border-blue-800/30 bg-blue-950/20";
// 28px "+ Adicionar …" button (outline sm: background .06, border .2, hover .1 and white text, even the blue/red one); on focus the border doesn't change, only the ring;
// icon with mr-1 like the reference, except on the icon-only button (px-0)
// tabler icons (stroke 2) whose drawing was already copied from the reference (help-circle same as ui.tsx's InfoTip); the magnifier and the box's ✓ stay lucide, like the reference
export const tabler = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const HelpIcon = ({ className }: { className?: string }) => <svg {...tabler} className={className}><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M12 16v.01" /><path d="M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483" /></svg>;
export const mini = "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] border border-input bg-input/30 px-2.5 text-xs font-medium shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:mr-1 [&_svg]:size-3 [&.px-0_svg]:mr-0";

// white bubble above the target, 10px arrow, fade + 95% zoom + 8px slide in 150 ms; the reference's distance: (i) and Atualizar lista 10, (?) 16
export function Bubble({ text, wide, offset = 10, className, children }: { text: ReactNode; wide?: boolean; offset?: number; className?: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={0} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={offset} className="z-[80]">
          <Tooltip.Popup className={cn("origin-[var(--transform-origin)] rounded-[8px] bg-foreground px-3 py-1.5 text-xs font-normal normal-case text-background transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0", wide ? "max-w-[320px] leading-[19.5px]" : "max-w-[250px]", className)}>
            {text}
            <Tooltip.Arrow className="size-2.5 rotate-45 rounded-[2px] bg-foreground data-[side=top]:-bottom-1" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

// (i): 16px info-circle, 14/20 text; `help` = 14px help-circle in a 24px round button that doesn't grow the row (-my-1);
// `label` gives the name "Ajuda sobre …"; `span` when already inside a button; `className` goes to the bubble (e.g. width).
// The (?) has the default cursor and, on focus, a cyan ring with a 1px white gap, like the reference
export function Info({ text, help, span, label, className }: { text: string; help?: boolean; span?: boolean; label?: string; className?: string }) {
  if (help) return <Bubble wide offset={16} text={text}><button type="button" aria-label={label ? `Ajuda sobre ${label}` : text} className="-my-1 -mr-1 ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"><HelpIcon className="size-3.5" /><span className="sr-only">{text}</span></button></Bubble>;
  const bubble = <p className="text-sm">{text}</p>;
  if (span) return <Bubble className={className} text={bubble}><span className="inline-flex cursor-help text-muted-foreground"><IconInfoCircle className="size-4" /></span></Bubble>;
  return <Bubble className={className} text={bubble}><button type="button" aria-label={text} className="inline-flex shrink-0 cursor-pointer rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"><IconInfoCircle className="size-4" /></button></Bubble>;
}

// 32×18.4 switch with a 16px dot (off rgba(163,204,238,.16)); the background switches instantly and only the dot animates (150 ms); the green Advantage+ audience one is the same at 90%
export function Toggle({ on, onChange, label, green }: { on: boolean; onChange: (v: boolean) => void; label: string; green?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cn("inline-flex h-[1.15rem] w-8 shrink-0 cursor-pointer items-center rounded-full border border-transparent shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", green && "scale-90", on ? (green ? "bg-success" : "bg-primary") : "bg-[rgba(163,204,238,0.16)]")}>
      <span className={cn("block size-4 rounded-full bg-white transition-transform duration-150", on ? "translate-x-[14px]" : "translate-x-0")} />
    </button>
  );
}

// 16px checkbox, radius 6, xs shadow, blue only with lucide's 14px ✓ (unchecked with focus: cyan border); the input is hidden because globals.css
// (outside a layer) would force radius 4 and a background ✓. Must be inside a <label> (the click on the square comes through it)
export function Checkbox({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <span className="relative inline-flex size-4 shrink-0">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("flex size-4 items-center justify-center rounded-[6px] border shadow-xs transition-[color,box-shadow] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50", checked ? "border-primary bg-primary" : "border-input bg-input/30 peer-focus-visible:border-ring")}>{checked && <Check className="size-3.5 text-white" />}</span>
    </span>
  );
}

// the whole row is a 44px borderless button (hover rgb(31,36,53)); the arrow switches from ↑ to ↓, without rotating; on focus only the base outline.
// `infoClassName` goes to the (i) bubble (Sugestões: max-w-[280px]); `className` replaces the content spacing (default space-y-3)
export function CollapsibleSection({ title, icon: Icon, iconClassName, info, infoClassName, className, children }: { title: string; icon: ComponentType<{ className?: string }>; iconClassName?: string; info?: string; infoClassName?: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const Arrow = open ? IconChevronUp : IconChevronDown;
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 text-left transition-colors hover:bg-accent">
        <span className="flex items-center gap-2 text-sm font-semibold"><Icon className={cn("size-4", iconClassName)} />{title}{info && <Info span text={info} className={infoClassName} />}</span>
        <Arrow className="size-4 shrink-0 text-muted-foreground" />
      </button>
      {open && <div className={cn("space-y-3 pt-2", className)}>{children}</div>}
    </div>
  );
}

export const Title = ({ icon: Icon, iconClassName, className, children }: { icon?: ComponentType<{ className?: string }>; iconClassName?: string; className?: string; children: ReactNode }) => (
  <span className={cn("flex items-center gap-2 text-sm font-medium", className)}>{Icon && <Icon className={cn("size-4 text-primary", iconClassName)} />}{children}</span>
);

// chips: the whole chip removes, without truncating the name (22px; stretches to the height of the button beside it); focus with cyan border, 3px ring and outline. vermelha (locations, languages, audiences);
// grupo (continent/country group); azul (interests); roxo (behaviors); exclusaoLocal (excluded location)
export type Tag = { k: string; l: string; icon?: ReactNode };
const TONES = {
  vermelha: "py-0.5 bg-destructive font-medium text-white hover:bg-destructive/20 hover:text-destructive",
  grupo: "py-0.5 bg-primary/90 font-medium text-white",
  azul: "h-[22px] bg-blue-900/30 text-blue-300 hover:bg-destructive/20 hover:text-destructive",
  roxo: "h-[22px] bg-purple-900/30 text-purple-300 hover:bg-destructive/20 hover:text-destructive",
  exclusaoLocal: "py-0.5 bg-[rgba(234,81,83,0.6)] font-medium text-white hover:bg-[rgba(234,81,83,0.8)]",
};
export function TagList({ items, onRemove, tone = "vermelha", prefix = "Remover", className }: { items: Tag[]; onRemove: (k: string) => void; tone?: keyof typeof TONES; prefix?: string; className?: string }) {
  if (!items.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {items.map((i) => (
        <button key={i.k} type="button" aria-label={`${prefix} ${i.l}`} onClick={() => onRemove(i.k)} className={cn("inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-transparent px-2 text-left text-xs transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", TONES[tone])}>
          {i.icon}<span>{i.l}</span><IconX className="size-3 shrink-0" />
        </button>
      ))}
    </div>
  );
}

export type PickOption = { value: string; label: string; sub?: ReactNode; on?: boolean; icon?: ReactNode; f?: Found };
export type OptionGroup = { label?: string; items: PickOption[] };
type SearchFn = (q: string) => Promise<{ ok: true; results: Found[] } | { ok: false; error: string }>;

// "+ Adicionar …": floating list 4px below, left-aligned, search already focused (with `header`, focus goes to the 1st tab), gray ✓ on the left;
// picking closes (`keepOpen`: stays open). `groups` filters in the browser; `run` searches on Meta (2+ letters, 300 ms wait): during the
// wait the previous list stays (without it, the empty one) and, once the search has been sent, "Buscando..."; an already chosen item is dimmed.
// The 1st item comes highlighted; ↑ ↓ move the highlight and Enter picks. `resetKey`: changing it (e.g. the `header`'s tab) clears the search and the results
export function Chooser({ children, className, label, width, searchPlaceholder, groups = [], run, toOption, resultsLabel, notice, emptyText = "Nenhum resultado encontrado", header, resetKey, bold, keepOpen, disabled, title, defaultOpen, onOpen, onPick, onClose }: {
  children: ReactNode; className: string; label?: string; width: number; searchPlaceholder: string;
  groups?: OptionGroup[]; run?: SearchFn; toOption?: (f: Found) => PickOption; resultsLabel?: string; notice?: ReactNode; emptyText?: string; header?: ReactNode; resetKey?: string; bold?: boolean; keepOpen?: boolean;
  disabled?: boolean; title?: string; defaultOpen?: boolean; onOpen?: () => void; onPick: (o: PickOption) => void; onClose?: (picked: boolean) => void;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [res, setRes] = useState<{ q: string; c?: string; items?: Found[]; error?: string } | null>(null);
  const [requested, setRequested] = useState<string | null>(null); // term whose search has already been sent (the wait passed)
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (resetKey !== prevResetKey) { setPrevResetKey(resetKey); setQ(""); setRes(null); setRequested(null); setActive(0); }
  const input = useRef<HTMLInputElement>(null);
  const term = q.trim();
  const remote = !!run && term.length >= 2;
  const search = useEffectEvent(async (t: string) => {
    if (!run) return;
    setRequested(t);
    const c = resetKey, r = await run(t);
    setRes(r.ok ? { q: t, c, items: r.results } : { q: t, c, error: r.error });
  });
  useEffect(() => {
    if (term.length < 2) return;
    const t = setTimeout(() => void search(term), 300);
    return () => clearTimeout(t);
  }, [term]);
  const fromTab = res?.c === resetKey ? res : null; // a result from another tab doesn't show
  const ready = fromTab?.q === term ? fromTab : null;
  const list = ready ?? (requested === term ? null : fromTab); // while waiting, the previous search's list
  const f = term.toLowerCase();
  const tooShort = !!run && term.length === 1; // 1 letter in a Meta search: only the notice, like the reference
  const vis: OptionGroup[] = remote
    ? list?.items?.length ? [{ label: resultsLabel, items: list.items.map(toOption ?? ((x) => ({ value: x.key, label: x.name, sub: x.detail, f: x }))) }] : []
    : tooShort ? [] : groups.map((g) => ({ ...g, items: g.items.filter((i) => !f || i.label.toLowerCase().includes(f)) })).filter((g) => g.items.length);
  const error = remote ? ready?.error : undefined;
  const msg = remote ? (!ready && requested === term ? "Buscando..." : error ?? (vis.length ? null : emptyText)) : vis.length ? null : run && term.length < 2 ? "Digite pelo menos 2 caracteres" : emptyText;
  const flat = vis.flatMap((g) => g.items);
  const close = (picked: boolean) => { setOpen(false); setQ(""); onClose?.(picked); };
  const choose = (i: PickOption) => { if (i.on) return; onPick(i); if (!keepOpen) close(true); };
  const onKeys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (flat.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : flat.length - 1)) % flat.length); }
    else if (e.key === "Enter" && flat[active]) { e.preventDefault(); choose(flat[active]); }
  };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { if (o) { setOpen(true); setActive(0); onOpen?.(); } else close(false); }}>
      <Popover.Trigger aria-label={label} disabled={disabled} title={title} className={className}>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-[70]">
          <Popover.Popup initialFocus={header ? true : input} style={{ width }} className="max-w-[var(--available-width)] origin-[var(--transform-origin)] overflow-hidden rounded-[8px] border border-border bg-card text-sm text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {header}
            <div className="flex h-9 items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 opacity-50" />
              <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKeys} placeholder={searchPlaceholder} aria-label={searchPlaceholder} className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            {/* like cmdk: p-1 on each group (8px between groups), message without extra padding and thin scrollbar */}
            <div className="max-h-[300px] overflow-y-auto [scrollbar-width:thin]">
              {notice && <div className="p-1"><div className="px-2 py-1.5 text-xs">{notice}</div></div>}
              {msg && !(notice && msg === emptyText) && <p role={error ? "alert" : "status"} className={cn("py-6 text-center text-sm", error ? "text-destructive" : msg === emptyText ? "text-foreground" : "text-muted-foreground")}>{msg}</p>}
              {vis.map((g, gi) => (
                <div key={g.label ?? gi} role="group" aria-label={g.label} className="p-1">
                  {g.label && <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{g.label}</p>}
                  {g.items.map((i) => {
                    const idx = flat.indexOf(i);
                    return (
                    <button key={i.value} type="button" aria-pressed={!!i.on} disabled={i.on} onMouseMove={() => setActive(idx)} onClick={() => choose(i)} className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-left outline-none focus-visible:bg-accent disabled:cursor-default disabled:opacity-50", idx === active && "bg-accent")}>
                      <IconCheck className={cn("mr-2 size-4 shrink-0 text-muted-foreground", !i.on && "invisible")} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block", bold ? "whitespace-normal font-medium" : "truncate")}>{i.label}</span>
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
