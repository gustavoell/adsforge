"use client";
import { type LucideIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Dica } from "@/components/dica";
import { cn } from "@/lib/utils";

// campos no visual da referência: borda --input, fundo input/30, sombra xs, 14/20, sem hover; foco = borda ciano (#00a6e2) + anel de 3px
// só cor e anel fazem transição (borda e fundo trocam na hora); o input desabilitado não recebe o ponteiro, como o Input da referência
const ctl = "rounded-[8px] border border-input bg-input/30 text-sm shadow-xs outline-none transition-[color,box-shadow] duration-150 placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 [&:is(input)]:disabled:pointer-events-none";
const foco = "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
export const field = `h-9 px-3 py-1 ${ctl} ${foco}`;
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
export function Section({ title, hint, icon: Icon, iconClassName, info, right, className, children }: { title: React.ReactNode; hint?: string; icon?: LucideIcon; iconClassName?: string; info?: React.ReactNode; right?: React.ReactNode; className?: string; children: React.ReactNode }) {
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

// botão pílula roxa (Gerar): 67×24, 10px/500, brilho ciano pulsando; o fundo do hover entra na hora
export function GerarButton({ children, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={cn("inline-flex h-6 min-w-[67px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-purple-500 bg-input/30 px-2.5 text-[10px] font-medium text-purple-400 outline-none transition-[color,box-shadow] duration-150 animate-[glow-pulse_2.5s_ease-in-out_infinite] hover:bg-purple-900/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:animate-none disabled:opacity-50 [&_svg]:size-3", className)}>{children}</button>;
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

// cores das variáveis no modelo de nome (fundo 9%, contorno 21%), como as fichas da referência
const AZUL = "bg-[#3b82f6]/9 text-[#3b82f6] ring-[#3b82f6]/21";
const ROXO = "bg-[#a855f7]/9 text-[#a855f7] ring-[#a855f7]/21";
const VERDE = "bg-[#10b981]/9 text-[#10b981] ring-[#10b981]/21";
const CIANO = "bg-[#06b6d4]/9 text-[#06b6d4] ring-[#06b6d4]/21";
const AMBAR = "bg-[#fbbf24]/9 text-[#fbbf24] ring-[#fbbf24]/21";
// "Sugestões de variáveis" do "{{": as 8 primeiras com os textos da referência, depois as demais do AdsForge
const SUGESTOES: [token: string, rotulo: string, texto: string, cor: string][] = [
  ["{conta}", "Conta (Nome)", "Nome da conta de anúncio (dinâmico)", AZUL],
  ["{apelido}", "Conta (Apelido)", "Apelido personalizado da conta (dinâmico)", AZUL],
  ["{conta_id}", "Conta (ID)", "Últimos 6 dígitos do ID (dinâmico)", AZUL],
  ["{criativo}", "Criativos", "Nomes dos arquivos [N1][N2] (dinâmico)", VERDE],
  ["{orcamento}", "Orçamento", "ABO, CBO, CAT|ABO ou CAT|CBO (dinâmico)", ROXO],
  ["{estrutura}", "Estrutura", "1-conjuntos-anúncios (dinâmico)", ROXO],
  ["{n}", "Sequencial", "Número que incrementa a cada registro (01, 02, 03...)", CIANO],
  ["{seq_global}", "Sequencial global", "Número único em toda a sua operação, que nunca reinicia entre lotes", ROXO],
  ["{campanha_n}", "Campanha nº", "Número da campanha no lote (dinâmico)", CIANO],
  ["{pixel}", "Pixel", "ID do pixel da conta (dinâmico)", ROXO],
  ["{objetivo}", "Objetivo", "Objetivo da campanha (dinâmico)", ROXO],
  ["{lote}", "ID da Fila", "Identificador do lote na Fila", ROXO],
  ["{pais}", "País", "Primeiro país da segmentação (dinâmico)", ROXO],
  ["{paises}", "Países", "Países da segmentação, unidos por + (dinâmico)", ROXO],
  ["{data}", "Data", "Data programada (DD/MM)", AMBAR],
  ["{ano}", "Ano", "Ano da data programada (AAAA)", AMBAR],
  ["{ano2}", "Ano 2dig", "Ano da data programada (AA)", AMBAR],
  ["{mes}", "Mês", "Mês da data programada (MM)", AMBAR],
  ["{dia}", "Dia", "Dia da data programada (DD)", AMBAR],
];
const TOKEN = /(\{\w+(?::[^{}]*)?\})/;
const corDe = (t: string) => SUGESTOES.find((s) => s[0] === t)?.[3] ?? (/^\{(data|hoje):/.test(t) ? AMBAR : "bg-muted text-foreground ring-border");
const marcas = (s: string) => s.split(TOKEN).map((p, i) => (i % 2 ? <mark key={i} className={cn("rounded-full ring-1 ring-inset", corDe(p))}>{p}</mark> : p));
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// modelo de nome (Campanha, Anúncio) no lugar do editor da referência: camada colorida por baixo (dá a altura e mostra o texto) e textarea
// transparente por cima, como o modelo da Nomenclatura; "{{" abre as sugestões 4px abaixo da linha, na coluna do "{{"
// shortcut: a variável aparece crua e colorida ({conta}), sem o rótulo nem o "×" das pílulas da referência (exigem editor rico); trocar se o AdsForge ganhar um
export function CampoModelo({ value, onChange, readOnly, className, ...p }: { value: string; onChange: (v: string) => void; readOnly?: boolean; className?: string; id?: string; placeholder?: string; "aria-label"?: string }) {
  const [ac, setAc] = useState<{ from: number; items: typeof SUGESTOES } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const pick = (i: number) => {
    if (!ac) return;
    const t = ac.items[i][0], caret = ac.from + t.length;
    onChange(value.slice(0, ac.from) + t + value.slice(ta.current?.selectionStart ?? value.length));
    setAc(null);
    requestAnimationFrame(() => { ta.current?.focus(); ta.current?.setSelectionRange(caret, caret); });
  };
  const { ativo, setAtivo, teclas, lista } = useRealce(ac?.items.length ?? 0, pick);
  return (
    <div className={cn("relative min-w-0 rounded-[8px] border border-input bg-background font-[ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] text-[13px] leading-[1.6] ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2", readOnly && "text-muted-foreground opacity-60", className)}>
      <div className="whitespace-pre-wrap break-words p-2">
        <span aria-hidden>{marcas(ac ? value.slice(0, ac.from) : value)}</span>
        {ac && (
          // âncora de largura zero no "{{": a lista fica na coluna dele
          <span className="relative">
            {/* a ficha encolhe e quebra em 2 linhas quando a descrição é longa, como na referência */}
            <ul ref={lista} role="listbox" aria-label="Sugestões de variáveis" onMouseDown={(e) => e.preventDefault()} className="absolute left-0 top-full z-10 mt-1 max-h-[194px] w-64 overflow-y-auto whitespace-normal rounded-[8px] border border-border bg-card p-1 font-sans shadow-lg">
              {ac.items.map(([t, l, d, c], i) => (
                <li key={t} role="option" aria-selected={i === ativo} onMouseMove={() => setAtivo(i)} onClick={() => pick(i)} className={cn("flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5", i === ativo && "bg-accent")}>
                  <span className={cn("rounded-[4px] px-1.5 py-0.5 text-[10px] font-semibold leading-[1.1]", c)}>{l}</span>
                  <span className="truncate text-xs text-muted-foreground">{d}</span>
                </li>
              ))}
            </ul>
          </span>
        )}
        <span aria-hidden>{ac && marcas(value.slice(ac.from))}{"​"}</span>
      </div>
      <textarea
        ref={ta} spellCheck={false} readOnly={readOnly} value={value} {...p}
        onChange={(e) => {
          const v = e.target.value.replace(/[\r\n]+/g, ""), pos = e.target.selectionStart;
          const m = /\{\{([^{}\s]*)$/.exec(v.slice(0, pos));
          const q = semAcento(m?.[1] ?? "");
          const items = m ? SUGESTOES.filter((s) => semAcento(`${s[0]} ${s[1]} ${s[2]}`).includes(q)) : [];
          onChange(v);
          setAc(m && items.length ? { from: pos - m[0].length, items } : null);
          setAtivo(0);
        }}
        onKeyDown={(e) => {
          if (!ac) { if (e.key === "Enter") e.preventDefault(); } // nome em uma linha só
          else if (e.key === "Tab") { e.preventDefault(); pick(ativo); }
          else if (e.key === "Escape") setAc(null);
          else teclas(e);
        }}
        onBlur={() => setAc(null)}
        className="absolute inset-0 size-full resize-none overflow-hidden bg-transparent p-2 text-transparent caret-foreground outline-none selection:bg-primary/30 placeholder:font-mono placeholder:text-sm placeholder:text-muted-foreground"
      />
    </div>
  );
}
