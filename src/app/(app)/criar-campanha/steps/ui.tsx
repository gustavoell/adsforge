"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Tip } from "@/components/tip";
import { cn } from "@/lib/utils";

// fields in the reference's look: --input border, input/30 background, xs shadow, 14/20, no hover; focus = cyan border (#00a6e2) + 3px ring
// only color and ring transition (border and background switch instantly); a disabled input gets no pointer, like the reference's Input
const ctl = "rounded-[8px] border border-input bg-input/30 text-sm shadow-xs outline-none transition-[color,box-shadow] duration-150 placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 [&:is(input)]:disabled:pointer-events-none";
const focusRing = "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
// the reference's Input paints the text selection primary with white text
export const field = `h-9 px-3 py-1 ${ctl} ${focusRing} selection:bg-primary selection:text-primary-foreground`;
export const area = `min-h-16 w-full resize-none px-3 py-2 leading-5 field-sizing-content ${ctl} ${focusRing}`;

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

// (?) with the white tip 16px above (10px arrow, 150 ms, the reference's 19.5 line-height), 4px after the text; name "Ajuda sobre <label>"
// and the tip text as description (sr-only); `open`/`onOpenChange` control the tip from outside
export function InfoTip({ text, label, open, onOpenChange }: { text: React.ReactNode; label?: string; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  const id = useId();
  return (
    <Tip text={text} sideOffset={16} className="leading-relaxed" open={open} onOpenChange={onOpenChange}>
      {/* focus: cyan ring with 1px white gap (the offset's default color), like the reference */}
      <button type="button" aria-label={label ? `Ajuda sobre ${label}` : "Ajuda"} aria-describedby={id} className="-my-1 -mr-1 ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1">
        {/* the reference's tabler help-circle (lucide's CircleHelp has a bigger hook) */}
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-3.5"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M12 16v.01" /><path d="M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483" /></svg>
        <span id={id} className="sr-only normal-case">{text}</span>
      </button>
    </Tip>
  );
}

// section card: 16/600 title (line-height 24) with icon, optional (?) and action on the right (title centered on it); 18px to the content, 12px between blocks
export function Section({ title, hint, icon: Icon, iconClassName, info, right, className, children }: { title: React.ReactNode; hint?: string; icon?: React.ComponentType<{ className?: string }>; iconClassName?: string; info?: React.ReactNode; right?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("rounded-[14px] border border-border bg-card px-4 pb-3.5 pt-2.5", className)}>
      <div className="mb-[18px] flex min-h-6 items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold leading-6">{Icon && <Icon className={cn("size-[18px] text-primary", iconClassName)} />}{title}{info && <InfoTip text={info} label={typeof title === "string" ? title : undefined} />}</h2>
          {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
        </div>
        {right}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

// purple pill button (Gerar): 24px tall and content width (67 with "Gerar"), icon 8px before the text, 10px/500, pulsing cyan glow; the hover background appears instantly
export function GenerateButton({ children, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={cn("inline-flex h-6 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-purple-500 bg-input/30 px-2.5 text-[10px] font-medium text-purple-400 outline-none transition-[color,box-shadow] duration-150 animate-[glow-pulse_2.5s_ease-in-out_infinite] hover:bg-purple-900/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:animate-none disabled:opacity-50 [&_svg]:mr-0.5 [&_svg]:size-3", className)}>{children}</button>;
}

// optional number: an empty field becomes undefined
export const num = (v: string): number | undefined => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

// section label inside the card (IDENTIFICAÇÃO, TIPO DE CAMPANHA…): 12px/600 uppercase, normal font
export const Eyebrow = ({ children }: { children: React.ReactNode }) => <h3 className="mt-3 flex items-center gap-1 text-[12px] font-semibold uppercase leading-4 tracking-wide text-muted-foreground first:mt-0">{children}</h3>;

// 32×18 switch with a 16px dot (green on Advantage+ audience, like the reference)
export function Switch({ on, onChange, label, disabled, tone, className }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; tone?: "green"; className?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("inline-flex h-[1.15rem] w-8 shrink-0 cursor-pointer items-center rounded-full border border-transparent shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50", on ? (tone === "green" ? "bg-success" : "bg-primary") : "bg-input/80", className)}>
      <span className={cn("block size-4 rounded-full bg-white transition-transform duration-150", on ? "translate-x-[14px]" : "translate-x-0")} />
    </button>
  );
}

// highlighted row of the lists (mouse and arrows; the 1st comes highlighted): ↑/↓ move and scroll to it, Enter picks
export function useHighlight(n: number, choose: (i: number) => void) {
  const [active, setA] = useState(0);
  const current = useRef(0); // mirror of the highlight: consecutive keys before the next render read the right value
  const setActive = (i: number) => { current.current = i; setA(i); };
  const listRef = useRef<HTMLUListElement>(null);
  const onKeys = (e: React.KeyboardEvent) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
      e.preventDefault();
      const i = (current.current + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      setActive(i);
      listRef.current?.querySelectorAll("li:not([aria-disabled=true])")[i]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && current.current < n) { e.preventDefault(); choose(current.current); }
  };
  return { active, setActive, onKeys, listRef };
}

// variable colors (9% background, 21% border), like the reference's pills and chips
const BLUE = "border-[#3b82f6]/21 bg-[#3b82f6]/9 text-[#3b82f6]";
const PURPLE = "border-[#a855f7]/21 bg-[#a855f7]/9 text-[#a855f7]";
const GREEN = "border-[#10b981]/21 bg-[#10b981]/9 text-[#10b981]";
const CYAN = "border-[#06b6d4]/21 bg-[#06b6d4]/9 text-[#06b6d4]";
const AMBER = "border-warning/21 bg-warning/9 text-warning";
const GRAY = "border-border bg-muted text-foreground";
export type Var = [token: string, label: string, text: string, color: string];
// labels of the variables the Name can have (Naming inserts all of them); in Campaign and Ad Set "{{" suggests only the first 8, with the reference's texts
const VARS: Var[] = [
  ["{conta}", "Conta (Nome)", "Nome da conta de anúncio (dinâmico)", BLUE],
  ["{apelido}", "Conta (Apelido)", "Apelido personalizado da conta (dinâmico)", BLUE],
  ["{conta_id}", "Conta (ID)", "Últimos 6 dígitos do ID (dinâmico)", BLUE],
  ["{criativo}", "Criativos", "Nomes dos arquivos [N1][N2] (dinâmico)", GREEN],
  ["{orcamento}", "Orçamento", "ABO, CBO, CAT|ABO ou CAT|CBO (dinâmico)", PURPLE],
  ["{estrutura}", "Estrutura", "1-conjuntos-anúncios (dinâmico)", PURPLE],
  ["{n}", "Sequencial", "Número que incrementa a cada registro (01, 02, 03...)", CYAN],
  ["{seq_global}", "Sequencial global", "Número único em toda a sua operação, que nunca reinicia entre lotes", PURPLE],
  ["{campanha_n}", "Campanha nº", "Número da campanha no lote (dinâmico)", CYAN],
  // the ad set Naming inserts these two; without them the Ad Set Name pill would come out raw
  ["{conjunto_n}", "Conjunto", "Número do conjunto na campanha (dinâmico)", BLUE],
  ["{criativos}", "Criativos", "Nomes dos arquivos [N1][N2] (dinâmico)", GREEN],
  ["{pixel}", "Pixel", "ID do pixel da conta (dinâmico)", PURPLE],
  ["{objetivo}", "Objetivo", "Objetivo da campanha (dinâmico)", PURPLE],
  ["{lote}", "ID da Fila", "Identificador do lote na Fila", PURPLE],
  ["{pais}", "País", "Primeiro país da segmentação (dinâmico)", PURPLE],
  ["{paises}", "Países", "Países da segmentação, unidos por - (dinâmico)", PURPLE],
  ["{data}", "Data", "Data programada (DD/MM)", AMBER],
  ["{ano}", "Ano", "Ano da data programada (AAAA)", AMBER],
  ["{ano2}", "Ano 2dig", "Ano da data programada (AA)", AMBER],
  ["{mes}", "Mês", "Mês da data programada (MM)", AMBER],
  ["{dia}", "Dia", "Dia da data programada (DD)", AMBER],
];
const SUGGESTIONS = VARS.slice(0, 8);
// the Ad Name's "{{" list, in the reference's order and texts; Catalog, Product Set and the "Atual" dates are left out
// (AdsForge has no catalog and the current-date texts weren't copied)
export const AD_VARS: Var[] = [
  ["{conta}", "Conta (Nome)", "Nome da conta de anúncio (dinâmico)", BLUE],
  ["{apelido}", "Conta (Apelido)", "Apelido personalizado da conta (dinâmico)", BLUE],
  ["{conta_id}", "Conta (ID)", "Últimos 6 dígitos do ID (dinâmico)", BLUE],
  ["{criativos}", "Criativos", "Nomes dos arquivos [N1][N2] (dinâmico)", GREEN],
  ["{orcamento}", "Orçamento", "ABO, CBO, CAT|ABO ou CAT|CBO (dinâmico)", PURPLE],
  ["{estrutura}", "Estrutura", "1-conjuntos-anúncios (dinâmico)", PURPLE],
  ["{n}", "Sequencial", "Número que incrementa a cada registro (01, 02, 03...)", CYAN],
  ["{seq_global}", "Sequencial global", "Número único em toda a sua operação, que nunca reinicia entre lotes", PURPLE],
  ["{criativo}", "Criativo", "Nome do criativo individual (sem colchetes)", GREEN],
  ["{pixel}", "Pixel", "ID do pixel do Facebook (dinâmico)", PURPLE],
  ["{objetivo}", "Objetivo", "Objetivo da campanha (Vendas, Engajamento, etc.)", PURPLE],
  ["{pagina}", "Página", "Nome da página do anúncio (dinâmico)", PURPLE],
  ["{lote}", "ID da Fila", "Short ID da fila de processamento (8 chars)", PURPLE],
  ["{pais}", "País", "Primeiro país do targeting em ISO (dinâmico)", PURPLE],
  ["{paises}", "Países", "Todos os países do targeting concatenados com '-'", PURPLE],
  ["{ano}", "Ano", "Ano completo da data programada (2026)", AMBER],
  ["{ano2}", "Ano 2dig", "Ano curto da data programada (26)", AMBER],
  ["{mes}", "Mês", "Mês da data programada (01-12)", AMBER],
  ["{dia}", "Dia", "Dia da data programada (01-31)", AMBER],
];
const TOKEN = /(\{\w+(?::[^{}]*)?\})/;
const stripAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
// the "{{" list: up to 8 variables matching the search in the token, label or text, in list order (like the reference)
export const suggest = (vars: Var[], q: string) => vars.filter((s) => stripAccents(`${s[0]} ${s[1]} ${s[2]}`).includes(stripAccents(q))).slice(0, 8);
// Backspace right after a pill: the variable turns back into text without the "}", for editing, like the reference; null = regular Backspace
export const dropClosingBrace = (v: string, pos: number) => (/\{\w+(?::[^{}]*)?\}$/.test(v.slice(0, pos)) ? v.slice(0, pos - 1) + v.slice(pos) : null);
// label from the field's list (or the general table); date with the format; custom by its name; the rest shows raw
function pillOf(t: string, vars: Var[]): [label: string, color: string] {
  const v = [...vars, ...VARS].find((s) => s[0] === t);
  if (v) return [v[1], v[3]];
  const m = /^\{(data|hoje|x):(.*)\}$/.exec(t);
  if (!m) return [t, GRAY];
  return m[1] === "x" ? [m[2], GRAY] : [`${m[1] === "data" ? "Data" : "Data atual"} (${m[2]})`, AMBER];
}

const X_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" class="size-2.5"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
// the reference's pill (26px: 12/600, 4×12; hover lightens and adds a shadow; "×" in a 16px circle only on hover, red under the mouse);
// built by hand because the editor is contenteditable (React doesn't touch its children)
function pill(t: string, vars: Var[]) {
  const [label, color] = pillOf(t, vars);
  const s = document.createElement("span");
  s.contentEditable = "false";
  s.dataset.token = t;
  s.className = cn("group inline-flex cursor-default select-none items-center gap-1 rounded-full border px-3 py-1 align-middle text-xs font-semibold leading-none transition-all duration-150 hover:bg-[color-mix(in_oklab,currentColor_14.5%,transparent)] hover:shadow-[0_1px_3px_0_color-mix(in_oklab,currentColor_12.5%,transparent)]", color);
  const x = document.createElement("button");
  x.type = "button";
  x.tabIndex = -1;
  x.title = "Remover variavel";
  x.dataset.remover = "";
  x.className = "-mr-0.5 ml-0.5 inline-flex size-4 cursor-pointer items-center justify-center rounded-full bg-[color-mix(in_oklab,currentColor_12.5%,transparent)] opacity-0 transition-all duration-150 group-hover:opacity-100 hover:bg-destructive/25 hover:text-destructive";
  x.innerHTML = X_ICON;
  s.append(label, x);
  return s;
}
// editor text: each pill counts as the whole variable (non-breaking space becomes a regular space)
const readText = (n: Node): string => (n.nodeType === Node.TEXT_NODE ? (n as Text).data.replace(/ /g, " ") : ((n as HTMLElement).dataset?.token ?? [...n.childNodes].map(readText).join("")));
// repaints the editor: loose text and one pill per variable (without `vars` = read-only, plain text)
function paint(el: HTMLElement, v: string, vars?: Var[]) {
  el.replaceChildren(...(vars ? v.split(TOKEN) : [v]).flatMap((p, i): Node[] => (vars && i % 2 ? [pill(p, vars)] : p ? [document.createTextNode(p)] : [])));
}
// caret position in the editor text; null when the selection is outside it
function caretPos(el: HTMLElement) {
  const s = getSelection();
  if (!s?.focusNode || !el.contains(s.focusNode)) return null;
  const r = document.createRange();
  r.setStart(el, 0);
  r.setEnd(s.focusNode, s.focusOffset);
  return readText(r.cloneContents()).replace(/[\r\n]+/g, "").length;
}
// puts the caret at text position `pos`; never inside a pill
function placeCaret(el: HTMLElement, pos: number) {
  const s = getSelection();
  const nodes = [...el.childNodes];
  for (const [i, n] of nodes.entries()) {
    const len = readText(n).length;
    if (n.nodeType === Node.TEXT_NODE && pos <= len) return s?.collapse(n, pos);
    if (pos < len) return s?.collapse(el, i);
    pos -= len;
  }
  s?.collapse(el, nodes.length);
}

// Campaign, Ad Set and Ad Name: single-line editor (contenteditable) where each variable becomes a pill with a label and "×", like the reference;
// "{{" opens the suggestions at the caret (`suggestions`: the level's list)
export function NameField({ value, onChange, readOnly = false, id = "nome-campanha", placeholder = "Digite o nome da campanha...", label, className, suggestions = SUGGESTIONS }: { value: string; onChange: (v: string) => void; readOnly?: boolean; id?: string; placeholder?: string; label?: string; className?: string; suggestions?: Var[] }) {
  const [ac, setAc] = useState<{ from: number; to: number; items: Var[]; x: number; y: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const ed = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null); // what the editor shows ("1" in front = read-only): a value that comes back unchanged doesn't repaint and the caret stays put
  useLayoutEffect(() => {
    const k = `${readOnly ? 1 : 0}${value}`;
    if (ed.current && shown.current !== k) { shown.current = k; paint(ed.current, value, readOnly ? undefined : suggestions); }
  }, [value, readOnly, suggestions]);
  const changed = (v: string) => { shown.current = `0${v}`; onChange(v); };
  const pick = (i: number) => {
    const el = ed.current;
    if (!ac || !el) return;
    const t = ac.items[i][0], current = readText(el);
    const v = current.slice(0, ac.from) + t + current.slice(ac.to);
    paint(el, v, suggestions);
    placeCaret(el, ac.from + t.length);
    changed(v);
    setAc(null);
  };
  const { active, setActive, onKeys, listRef } = useHighlight(ac?.items.length ?? 0, pick);
  // after each keystroke: a variable typed or pasted whole, a line break and the <br> the browser leaves trigger a repaint (the caret goes back in place)
  const sync = () => {
    const el = ed.current, boxEl = boxRef.current;
    if (!el || !boxEl) return;
    const pos = caretPos(el);
    const v = readText(el).replace(/[\r\n]+/g, "");
    if ([...el.childNodes].some((n) => (n.nodeType === Node.TEXT_NODE ? /[\r\n]/.test((n as Text).data) || TOKEN.test((n as Text).data) : !(n as HTMLElement).dataset?.token))) {
      paint(el, v, suggestions);
      if (pos !== null) placeCaret(el, pos);
    }
    changed(v);
    const m = pos === null ? null : /\{\{([^{}\s]*)$/.exec(v.slice(0, pos));
    const items = m ? suggest(suggestions, m[1]) : [];
    const sel = getSelection();
    if (!m || !items.length || pos === null || !sel?.rangeCount) setAc(null);
    else {
      // the list opens at the caret, 4px below it
      const c = sel.getRangeAt(0).getBoundingClientRect(), b = boxEl.getBoundingClientRect();
      setAc({ from: pos - m[0].length, to: pos, items, x: c.left - b.left - boxEl.clientLeft, y: c.bottom - b.top - boxEl.clientTop + 4 });
    }
    setActive(0);
  };
  // copying takes the variables ({conta}), not the pill labels
  const copy = (e: React.ClipboardEvent, cut: boolean) => {
    const s = getSelection();
    if (!s?.rangeCount || s.isCollapsed) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", readText(s.getRangeAt(0).cloneContents()));
    if (cut && !readOnly) { s.deleteFromDocument(); sync(); }
  };
  return (
    <div ref={boxRef} className={cn("relative min-w-0 grow basis-48 rounded-[8px] border border-input bg-background font-[ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] text-[13px] leading-[1.6] ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2", readOnly && "text-muted-foreground opacity-60", className)}>
      <div
        ref={ed} id={id} role="textbox" aria-label={label} aria-labelledby={label ? undefined : "rotulo-nome"} aria-readonly={readOnly || undefined} aria-placeholder={placeholder} data-placeholder={placeholder}
        contentEditable={readOnly ? false : "plaintext-only"} spellCheck={false}
        onInput={(e) => { if (!(e.nativeEvent as InputEvent).isComposing) sync(); }}
        onCompositionEnd={sync}
        onKeyDown={(e) => {
          const el = e.currentTarget, pos = e.key === "Backspace" && getSelection()?.isCollapsed ? caretPos(el) : null;
          const unclosed = pos === null ? null : dropClosingBrace(readText(el).replace(/[\r\n]+/g, ""), pos);
          if (unclosed !== null) { e.preventDefault(); paint(el, unclosed, suggestions); placeCaret(el, pos! - 1); sync(); }
          else if (!ac) { if (e.key === "Enter") e.preventDefault(); } // single-line name
          else if (e.key === "Tab") { e.preventDefault(); pick(active); }
          else if (e.key === "Escape") setAc(null);
          else onKeys(e);
        }}
        onBlur={() => setAc(null)}
        // the pill's "×": removes the variable without moving the caret
        onMouseDown={(e) => {
          const x = e.target instanceof Element ? e.target.closest("[data-remover]") : null;
          if (!x || readOnly) return;
          e.preventDefault();
          x.parentElement?.remove();
          sync();
        }}
        onCopy={(e) => copy(e, false)}
        onCut={(e) => copy(e, true)}
        // hint in ::before with line-height 1: when empty, the field keeps 38.8px; selection in the browser's color, like the reference
        className="whitespace-pre-wrap break-words p-2 outline-none empty:before:pointer-events-none empty:before:font-mono empty:before:text-sm empty:before:leading-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
      />
      {ac && (
        // the chip shrinks and wraps into 2 lines when the description is long, like the reference
        <ul ref={listRef} role="listbox" aria-label="Sugestões de variáveis" onMouseDown={(e) => e.preventDefault()} style={{ left: ac.x, top: ac.y }} className="absolute z-10 max-h-[194px] w-64 overflow-y-auto rounded-[8px] border border-border bg-card p-1 font-sans shadow-lg">
          {ac.items.map(([t, l, d, c], i) => (
            <li key={t} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => pick(i)} className={cn("flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 transition-colors", i === active && "bg-accent")}>
              <span className={cn("inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[10px] font-semibold leading-none", c)}>{l}</span>
              <span className="truncate text-xs text-muted-foreground">{d}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Ad Name: the same pill editor, with that level's "{{" list from the reference
export function TemplateField({ "aria-label": label, ...p }: { value: string; onChange: (v: string) => void; readOnly?: boolean; className?: string; id?: string; placeholder?: string; "aria-label"?: string }) {
  return <NameField id="nome-anuncio" label={label} suggestions={AD_VARS} {...p} />;
}
