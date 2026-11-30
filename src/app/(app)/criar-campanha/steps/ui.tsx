"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Dica } from "@/components/dica";
import { cn } from "@/lib/utils";

// campos no visual da referência: borda --input, fundo input/30, sombra xs, 14/20, sem hover; foco = borda ciano (#00a6e2) + anel de 3px
// só cor e anel fazem transição (borda e fundo trocam na hora); o input desabilitado não recebe o ponteiro, como o Input da referência
const ctl = "rounded-[8px] border border-input bg-input/30 text-sm shadow-xs outline-none transition-[color,box-shadow] duration-150 placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 [&:is(input)]:disabled:pointer-events-none";
const foco = "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
// o Input da referência pinta a seleção de texto de primary com texto branco
export const field = `h-9 px-3 py-1 ${ctl} ${foco} selection:bg-primary selection:text-primary-foreground`;
export const area = `min-h-16 w-full resize-none px-3 py-2 leading-5 field-sizing-content ${ctl} ${foco}`;

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

// (?) com a dica branca 16px acima (seta de 10px, 150 ms, entrelinha 19,5 da referência), 4px depois do texto; nome "Ajuda sobre <label>"
// e o texto da dica como descrição (sr-only); `open`/`onOpenChange` controlam a dica por fora
export function InfoTip({ text, label, open, onOpenChange }: { text: React.ReactNode; label?: string; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  const id = useId();
  return (
    <Dica text={text} sideOffset={16} className="leading-relaxed" open={open} onOpenChange={onOpenChange}>
      {/* foco: anel ciano com 1px de folga branca (cor padrão do offset), como na referência */}
      <button type="button" aria-label={label ? `Ajuda sobre ${label}` : "Ajuda"} aria-describedby={id} className="-my-1 -mr-1 ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1">
        {/* help-circle do tabler da referência (o CircleHelp do lucide tem o gancho maior) */}
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-3.5"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M12 16v.01" /><path d="M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483" /></svg>
        <span id={id} className="sr-only normal-case">{text}</span>
      </button>
    </Dica>
  );
}

// cartão de seção: título 16/600 (entrelinha 24) com ícone, (?) opcional e ação à direita (título centrado nela); 18px até o conteúdo, 12px entre blocos
export function Section({ title, hint, icon: Icon, iconClassName, info, right, className, children }: { title: React.ReactNode; hint?: string; icon?: React.ComponentType<{ className?: string }>; iconClassName?: string; info?: React.ReactNode; right?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("rounded-[14px] border border-border bg-card px-4 pb-3.5 pt-2.5 shadow-sm", className)}>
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

// botão pílula roxa (Gerar): 24px de altura e a largura do conteúdo (67 com "Gerar"), ícone 8px antes do texto, 10px/500, brilho ciano pulsando; o fundo do hover entra na hora
export function GerarButton({ children, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={cn("inline-flex h-6 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-purple-500 bg-input/30 px-2.5 text-[10px] font-medium text-purple-400 outline-none transition-[color,box-shadow] duration-150 animate-[glow-pulse_2.5s_ease-in-out_infinite] hover:bg-purple-900/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:animate-none disabled:opacity-50 [&_svg]:mr-0.5 [&_svg]:size-3", className)}>{children}</button>;
}

// número opcional: campo vazio vira undefined
export const num = (v: string): number | undefined => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

// rótulo de seção dentro do cartão (IDENTIFICAÇÃO, TIPO DE CAMPANHA…): 12px/600 maiúsculo, fonte normal
export const Eyebrow = ({ children }: { children: React.ReactNode }) => <h3 className="mt-3 flex items-center gap-1 text-[12px] font-semibold uppercase leading-4 tracking-wide text-muted-foreground first:mt-0">{children}</h3>;

// chave 32×18 com bolinha de 16px (verde no Advantage+ público, como na referência)
export function Switch({ on, onChange, label, disabled, tone, className }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; tone?: "green"; className?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("inline-flex h-[1.15rem] w-8 shrink-0 cursor-pointer items-center rounded-full border border-transparent shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50", on ? (tone === "green" ? "bg-emerald-500" : "bg-primary") : "bg-input/80", className)}>
      <span className={cn("block size-4 rounded-full bg-white transition-transform duration-150", on ? "translate-x-[14px]" : "translate-x-0")} />
    </button>
  );
}

// linha realçada das listas (mouse e setas; a 1ª já vem realçada): ↑/↓ movem e rolam até ela, Enter escolhe
export function useRealce(n: number, escolher: (i: number) => void) {
  const [ativo, setA] = useState(0);
  const atual = useRef(0); // espelho do realce: teclas seguidas antes do próximo render leem o valor certo
  const setAtivo = (i: number) => { atual.current = i; setA(i); };
  const lista = useRef<HTMLUListElement>(null);
  const teclas = (e: React.KeyboardEvent) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
      e.preventDefault();
      const i = (atual.current + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      setAtivo(i);
      lista.current?.querySelectorAll("li:not([aria-disabled=true])")[i]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && atual.current < n) { e.preventDefault(); escolher(atual.current); }
  };
  return { ativo, setAtivo, teclas, lista };
}

// cores das variáveis (fundo 9%, borda 21%), como as pílulas e as fichas da referência
const AZUL = "border-[#3b82f6]/21 bg-[#3b82f6]/9 text-[#3b82f6]";
const ROXO = "border-[#a855f7]/21 bg-[#a855f7]/9 text-[#a855f7]";
const VERDE = "border-[#10b981]/21 bg-[#10b981]/9 text-[#10b981]";
const CIANO = "border-[#06b6d4]/21 bg-[#06b6d4]/9 text-[#06b6d4]";
const AMBAR = "border-[#fbbf24]/21 bg-[#fbbf24]/9 text-[#fbbf24]";
const CINZA = "border-border bg-muted text-foreground";
export type Var = [token: string, rotulo: string, texto: string, cor: string];
// rótulo das variáveis que o Nome pode ter (a Nomenclatura insere todas); na Campanha e no Conjunto o "{{" sugere só as 8 primeiras, com os textos da referência
const VARS: Var[] = [
  ["{conta}", "Conta (Nome)", "Nome da conta de anúncio (dinâmico)", AZUL],
  ["{apelido}", "Conta (Apelido)", "Apelido personalizado da conta (dinâmico)", AZUL],
  ["{conta_id}", "Conta (ID)", "Últimos 6 dígitos do ID (dinâmico)", AZUL],
  ["{criativo}", "Criativos", "Nomes dos arquivos [N1][N2] (dinâmico)", VERDE],
  ["{orcamento}", "Orçamento", "ABO, CBO, CAT|ABO ou CAT|CBO (dinâmico)", ROXO],
  ["{estrutura}", "Estrutura", "1-conjuntos-anúncios (dinâmico)", ROXO],
  ["{n}", "Sequencial", "Número que incrementa a cada registro (01, 02, 03...)", CIANO],
  ["{seq_global}", "Sequencial global", "Número único em toda a sua operação, que nunca reinicia entre lotes", ROXO],
  ["{campanha_n}", "Campanha nº", "Número da campanha no lote (dinâmico)", CIANO],
  // a Nomenclatura do conjunto insere estas duas; sem elas a pílula do Nome do Conjunto sairia crua
  ["{conjunto_n}", "Conjunto", "Número do conjunto na campanha (dinâmico)", AZUL],
  ["{criativos}", "Criativos", "Nomes dos arquivos [N1][N2] (dinâmico)", VERDE],
  ["{pixel}", "Pixel", "ID do pixel da conta (dinâmico)", ROXO],
  ["{objetivo}", "Objetivo", "Objetivo da campanha (dinâmico)", ROXO],
  ["{lote}", "ID da Fila", "Identificador do lote na Fila", ROXO],
  ["{pais}", "País", "Primeiro país da segmentação (dinâmico)", ROXO],
  ["{paises}", "Países", "Países da segmentação, unidos por - (dinâmico)", ROXO],
  ["{data}", "Data", "Data programada (DD/MM)", AMBAR],
  ["{ano}", "Ano", "Ano da data programada (AAAA)", AMBAR],
  ["{ano2}", "Ano 2dig", "Ano da data programada (AA)", AMBAR],
  ["{mes}", "Mês", "Mês da data programada (MM)", AMBAR],
  ["{dia}", "Dia", "Dia da data programada (DD)", AMBAR],
];
const SUGESTOES = VARS.slice(0, 8);
// lista do "{{" do Nome do Anúncio, na ordem e com os textos da referência; Catálogo, Conjunto de Produtos e as datas "Atual" ficam de fora
// (o AdsForge não tem catálogo e os textos das datas atuais não foram copiados)
export const VARS_ANUNCIO: Var[] = [
  ["{conta}", "Conta (Nome)", "Nome da conta de anúncio (dinâmico)", AZUL],
  ["{apelido}", "Conta (Apelido)", "Apelido personalizado da conta (dinâmico)", AZUL],
  ["{conta_id}", "Conta (ID)", "Últimos 6 dígitos do ID (dinâmico)", AZUL],
  ["{criativos}", "Criativos", "Nomes dos arquivos [N1][N2] (dinâmico)", VERDE],
  ["{orcamento}", "Orçamento", "ABO, CBO, CAT|ABO ou CAT|CBO (dinâmico)", ROXO],
  ["{estrutura}", "Estrutura", "1-conjuntos-anúncios (dinâmico)", ROXO],
  ["{n}", "Sequencial", "Número que incrementa a cada registro (01, 02, 03...)", CIANO],
  ["{seq_global}", "Sequencial global", "Número único em toda a sua operação, que nunca reinicia entre lotes", ROXO],
  ["{criativo}", "Criativo", "Nome do criativo individual (sem colchetes)", VERDE],
  ["{pixel}", "Pixel", "ID do pixel do Facebook (dinâmico)", ROXO],
  ["{objetivo}", "Objetivo", "Objetivo da campanha (Vendas, Engajamento, etc.)", ROXO],
  ["{pagina}", "Página", "Nome da página do anúncio (dinâmico)", ROXO],
  ["{lote}", "ID da Fila", "Short ID da fila de processamento (8 chars)", ROXO],
  ["{pais}", "País", "Primeiro país do targeting em ISO (dinâmico)", ROXO],
  ["{paises}", "Países", "Todos os países do targeting concatenados com '-'", ROXO],
  ["{ano}", "Ano", "Ano completo da data programada (2026)", AMBAR],
  ["{ano2}", "Ano 2dig", "Ano curto da data programada (26)", AMBAR],
  ["{mes}", "Mês", "Mês da data programada (01-12)", AMBAR],
  ["{dia}", "Dia", "Dia da data programada (01-31)", AMBAR],
];
const TOKEN = /(\{\w+(?::[^{}]*)?\})/;
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
// lista do "{{": até 8 variáveis com a busca no token, no rótulo ou no texto, na ordem da lista (como a referência)
export const sugerir = (vars: Var[], q: string) => vars.filter((s) => semAcento(`${s[0]} ${s[1]} ${s[2]}`).includes(semAcento(q))).slice(0, 8);
// Backspace logo depois de uma pílula: a variável volta a ser texto sem o "}", para editar, como na referência; null = Backspace comum
export const semFecho = (v: string, pos: number) => (/\{\w+(?::[^{}]*)?\}$/.test(v.slice(0, pos)) ? v.slice(0, pos - 1) + v.slice(pos) : null);
// rótulo da lista do campo (ou da tabela geral); data com o formato; personalizada pelo nome; o resto aparece cru
function pilulaDe(t: string, vars: Var[]): [rotulo: string, cor: string] {
  const v = [...vars, ...VARS].find((s) => s[0] === t);
  if (v) return [v[1], v[3]];
  const m = /^\{(data|hoje|x):(.*)\}$/.exec(t);
  if (!m) return [t, CINZA];
  return m[1] === "x" ? [m[2], CINZA] : [`${m[1] === "data" ? "Data" : "Data atual"} (${m[2]})`, AMBAR];
}

const XIS = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" class="size-2.5"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
// pílula da referência (26px: 12/600, 4×12; hover clareia e dá sombra; "×" num círculo de 16px só no hover, vermelho sob o mouse);
// montada à mão porque o editor é contenteditable (o React não mexe nos filhos dele)
function pilula(t: string, vars: Var[]) {
  const [rotulo, cor] = pilulaDe(t, vars);
  const s = document.createElement("span");
  s.contentEditable = "false";
  s.dataset.token = t;
  s.className = cn("group inline-flex cursor-default select-none items-center gap-1 rounded-full border px-3 py-1 align-middle text-xs font-semibold leading-none transition-all duration-150 hover:bg-[color-mix(in_oklab,currentColor_14.5%,transparent)] hover:shadow-[0_1px_3px_0_color-mix(in_oklab,currentColor_12.5%,transparent)]", cor);
  const x = document.createElement("button");
  x.type = "button";
  x.tabIndex = -1;
  x.title = "Remover variavel";
  x.dataset.remover = "";
  x.className = "-mr-0.5 ml-0.5 inline-flex size-4 cursor-pointer items-center justify-center rounded-full bg-[color-mix(in_oklab,currentColor_12.5%,transparent)] opacity-0 transition-all duration-150 group-hover:opacity-100 hover:bg-[#ef444440] hover:text-[#ef4444]";
  x.innerHTML = XIS;
  s.append(rotulo, x);
  return s;
}
// texto do editor: cada pílula vale a variável inteira (espaço fixo vira espaço comum)
const ler = (n: Node): string => (n.nodeType === Node.TEXT_NODE ? (n as Text).data.replace(/ /g, " ") : ((n as HTMLElement).dataset?.token ?? [...n.childNodes].map(ler).join("")));
// redesenha o editor: texto solto e uma pílula por variável (sem `vars` = só leitura, texto puro)
function desenhar(el: HTMLElement, v: string, vars?: Var[]) {
  el.replaceChildren(...(vars ? v.split(TOKEN) : [v]).flatMap((p, i): Node[] => (vars && i % 2 ? [pilula(p, vars)] : p ? [document.createTextNode(p)] : [])));
}
// posição do cursor no texto do editor; null quando a seleção está fora dele
function posicao(el: HTMLElement) {
  const s = getSelection();
  if (!s?.focusNode || !el.contains(s.focusNode)) return null;
  const r = document.createRange();
  r.setStart(el, 0);
  r.setEnd(s.focusNode, s.focusOffset);
  return ler(r.cloneContents()).replace(/[\r\n]+/g, "").length;
}
// põe o cursor na posição `pos` do texto; nunca dentro de uma pílula
function colocar(el: HTMLElement, pos: number) {
  const s = getSelection();
  const nos = [...el.childNodes];
  for (const [i, n] of nos.entries()) {
    const len = ler(n).length;
    if (n.nodeType === Node.TEXT_NODE && pos <= len) return s?.collapse(n, pos);
    if (pos < len) return s?.collapse(el, i);
    pos -= len;
  }
  s?.collapse(el, nos.length);
}

// Nome da Campanha, do Conjunto e do Anúncio: editor de uma linha (contenteditable) em que cada variável vira pílula com rótulo e "×", como na referência;
// "{{" abre as sugestões no cursor (`sugestoes`: a lista do nível)
export function NomeCampo({ value, onChange, readOnly = false, id = "nome-campanha", placeholder = "Digite o nome da campanha...", label, className, sugestoes = SUGESTOES }: { value: string; onChange: (v: string) => void; readOnly?: boolean; id?: string; placeholder?: string; label?: string; className?: string; sugestoes?: Var[] }) {
  const [ac, setAc] = useState<{ from: number; to: number; items: Var[]; x: number; y: number } | null>(null);
  const caixaRef = useRef<HTMLDivElement>(null);
  const ed = useRef<HTMLDivElement>(null);
  const visto = useRef<string | null>(null); // o que o editor mostra ("1" na frente = só leitura): o valor que volta igual não redesenha e o cursor fica onde está
  useLayoutEffect(() => {
    const k = `${readOnly ? 1 : 0}${value}`;
    if (ed.current && visto.current !== k) { visto.current = k; desenhar(ed.current, value, readOnly ? undefined : sugestoes); }
  }, [value, readOnly, sugestoes]);
  const mudou = (v: string) => { visto.current = `0${v}`; onChange(v); };
  const pick = (i: number) => {
    const el = ed.current;
    if (!ac || !el) return;
    const t = ac.items[i][0], atual = ler(el);
    const v = atual.slice(0, ac.from) + t + atual.slice(ac.to);
    desenhar(el, v, sugestoes);
    colocar(el, ac.from + t.length);
    mudou(v);
    setAc(null);
  };
  const { ativo, setAtivo, teclas, lista } = useRealce(ac?.items.length ?? 0, pick);
  // depois de cada digitação: variável digitada ou colada inteira, quebra de linha e o <br> que o navegador deixa fazem redesenhar (o cursor volta ao lugar)
  const sync = () => {
    const el = ed.current, caixaEl = caixaRef.current;
    if (!el || !caixaEl) return;
    const pos = posicao(el);
    const v = ler(el).replace(/[\r\n]+/g, "");
    if ([...el.childNodes].some((n) => (n.nodeType === Node.TEXT_NODE ? /[\r\n]/.test((n as Text).data) || TOKEN.test((n as Text).data) : !(n as HTMLElement).dataset?.token))) {
      desenhar(el, v, sugestoes);
      if (pos !== null) colocar(el, pos);
    }
    mudou(v);
    const m = pos === null ? null : /\{\{([^{}\s]*)$/.exec(v.slice(0, pos));
    const items = m ? sugerir(sugestoes, m[1]) : [];
    const sel = getSelection();
    if (!m || !items.length || pos === null || !sel?.rangeCount) setAc(null);
    else {
      // a lista abre no cursor, 4px abaixo dele
      const c = sel.getRangeAt(0).getBoundingClientRect(), b = caixaEl.getBoundingClientRect();
      setAc({ from: pos - m[0].length, to: pos, items, x: c.left - b.left - caixaEl.clientLeft, y: c.bottom - b.top - caixaEl.clientTop + 4 });
    }
    setAtivo(0);
  };
  // copiar leva as variáveis ({conta}), não os rótulos das pílulas
  const copiar = (e: React.ClipboardEvent, cortar: boolean) => {
    const s = getSelection();
    if (!s?.rangeCount || s.isCollapsed) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", ler(s.getRangeAt(0).cloneContents()));
    if (cortar && !readOnly) { s.deleteFromDocument(); sync(); }
  };
  return (
    <div ref={caixaRef} className={cn("relative min-w-0 grow basis-48 rounded-[8px] border border-input bg-background font-[ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] text-[13px] leading-[1.6] ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2", readOnly && "text-muted-foreground opacity-60", className)}>
      <div
        ref={ed} id={id} role="textbox" aria-label={label} aria-labelledby={label ? undefined : "rotulo-nome"} aria-readonly={readOnly || undefined} aria-placeholder={placeholder} data-placeholder={placeholder}
        contentEditable={readOnly ? false : "plaintext-only"} spellCheck={false}
        onInput={(e) => { if (!(e.nativeEvent as InputEvent).isComposing) sync(); }}
        onCompositionEnd={sync}
        onKeyDown={(e) => {
          const el = e.currentTarget, pos = e.key === "Backspace" && getSelection()?.isCollapsed ? posicao(el) : null;
          const sem = pos === null ? null : semFecho(ler(el).replace(/[\r\n]+/g, ""), pos);
          if (sem !== null) { e.preventDefault(); desenhar(el, sem, sugestoes); colocar(el, pos! - 1); sync(); }
          else if (!ac) { if (e.key === "Enter") e.preventDefault(); } // nome em uma linha só
          else if (e.key === "Tab") { e.preventDefault(); pick(ativo); }
          else if (e.key === "Escape") setAc(null);
          else teclas(e);
        }}
        onBlur={() => setAc(null)}
        // "×" da pílula: remove a variável sem tirar o cursor do lugar
        onMouseDown={(e) => {
          const x = e.target instanceof Element ? e.target.closest("[data-remover]") : null;
          if (!x || readOnly) return;
          e.preventDefault();
          x.parentElement?.remove();
          sync();
        }}
        onCopy={(e) => copiar(e, false)}
        onCut={(e) => copiar(e, true)}
        // dica no ::before com entrelinha 1: vazio, o campo continua com 38,8px; seleção na cor do navegador, como na referência
        className="whitespace-pre-wrap break-words p-2 outline-none empty:before:pointer-events-none empty:before:font-mono empty:before:text-sm empty:before:leading-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
      />
      {ac && (
        // a ficha encolhe e quebra em 2 linhas quando a descrição é longa, como na referência
        <ul ref={lista} role="listbox" aria-label="Sugestões de variáveis" onMouseDown={(e) => e.preventDefault()} style={{ left: ac.x, top: ac.y }} className="absolute z-10 max-h-[194px] w-64 overflow-y-auto rounded-[8px] border border-border bg-card p-1 font-sans shadow-lg">
          {ac.items.map(([t, l, d, c], i) => (
            <li key={t} role="option" aria-selected={i === ativo} onMouseMove={() => setAtivo(i)} onClick={() => pick(i)} className={cn("flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 transition-colors", i === ativo && "bg-accent")}>
              <span className={cn("inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[10px] font-semibold leading-none", c)}>{l}</span>
              <span className="truncate text-xs text-muted-foreground">{d}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Nome do Anúncio: o mesmo editor com pílulas, com a lista do "{{" desse nível na referência
export function CampoModelo({ "aria-label": label, ...p }: { value: string; onChange: (v: string) => void; readOnly?: boolean; className?: string; id?: string; placeholder?: string; "aria-label"?: string }) {
  return <NomeCampo id="nome-anuncio" label={label} sugestoes={VARS_ANUNCIO} {...p} />;
}
