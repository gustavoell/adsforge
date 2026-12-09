"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { Select as S } from "@base-ui/react/select";
import { Check, ChevronDown, X } from "lucide-react";
import { IconCalendar, IconCode, IconCopy, IconCurrencyDollar, IconDatabase, IconDeviceFloppy, IconFingerprint, IconHash, IconLayoutGrid, IconPlus, IconSitemap, IconSortAscendingNumbers, IconStack2, IconTag, IconTarget, IconTrash, IconUser, IconWand } from "@/components/icons/tabler";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Facebook } from "@/components/app/facebook-icon";
import { Button } from "@/components/ui/button";
import { DATE_FORMATS_BR, DATE_FORMATS_US, MAX_NAME_BYTES, posListaVars, renderName, type NameVars } from "@/lib/naming";
import { planShape, type BulkConfig } from "@/lib/bulk/schema";
import { cn } from "@/lib/utils";
import { salvarNamingPreset } from "../../presets/actions";
import type { Draft, Lookups } from "../types";
import { field } from "./ui";
import { copyText } from "@/lib/copy";

export type Level = "campaign" | "adset" | "ad";
export type NamingDraft = NonNullable<Draft["naming"]>;
const LEVEL_LABEL: Record<Level, string> = { campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };
const PLURAL: Record<Level, string> = { campaign: "campanhas", adset: "conjuntos", ad: "anúncios" };

type Chip = { label: string; token: string; icon: React.ComponentType<{ className?: string }>; fmt?: boolean };
// cores da referência: ficha do painel por grupo (formato de data mais claro, fundo /15 no hover) e o hex do selo no modelo, da prévia e da bolinha da lista
type Tone = "blue" | "cyan" | "purple" | "green" | "amber" | "hoje" | "orange" | "slate";
const TONE: Record<Tone, { chip: string; hex: string; fmt?: string }> = {
  blue: { chip: "border-blue-500/50 bg-blue-500/10 text-blue-500 hover:ring-blue-500/30", hex: "#3b82f6" },
  cyan: { chip: "border-cyan-500/50 bg-cyan-500/10 text-cyan-600 hover:ring-cyan-500/30", hex: "#06b6d4" },
  purple: { chip: "border-purple-500/50 bg-purple-500/10 text-purple-500 hover:ring-purple-500/30", hex: "#a855f7" },
  green: { chip: "border-[#4ade80]/50 bg-[#4ade80]/10 text-[#4ade80] hover:ring-[#4ade80]/30", hex: "#10b981" },
  amber: { chip: "border-[#fbbf24]/50 bg-[#fbbf24]/10 text-[#fbbf24] hover:ring-[#fbbf24]/30", hex: "#f59e0b", fmt: "border-[#fbbf24]/30 bg-[#fbbf24]/5 text-[#fbbf24] hover:bg-[#fbbf24]/15 hover:ring-[#fbbf24]/30" },
  hoje: { chip: "border-[#4ade80]/50 bg-[#4ade80]/10 text-[#4ade80] hover:ring-[#4ade80]/30", hex: "#22c55e", fmt: "border-[#4ade80]/30 bg-[#4ade80]/5 text-[#4ade80] hover:bg-[#4ade80]/15 hover:ring-[#4ade80]/30" },
  orange: { chip: "border-orange-500/50 bg-orange-500/10 text-orange-600 hover:ring-orange-500/30", hex: "#f97316" },
  slate: { chip: "border-border bg-muted/40 text-foreground hover:ring-border", hex: "#6b7280" },
};
// o nº do conjunto é "Índices" (azul) e os contadores são "Sequencial" (ciano), como na referência
const toneOf = (t: string): Tone =>
  /^{(conta|apelido|conta_id|conjunto_n)}$/.test(t) ? "blue"
  : /^{(n|campanha_n|anuncio_n)}$/.test(t) ? "cyan"
  : /^{(orcamento|estrutura|seq_global|pixel|objetivo|pagina|lote|pais|paises)}$/.test(t) ? "purple"
  : /^{criativos?}$/.test(t) ? "green"
  : /^{hoje:/.test(t) ? "hoje"
  : /^{(data|ano|ano2|mes|dia)[}:]/.test(t) ? "amber"
  : /^{x:/.test(t) ? "orange"
  : "slate";
// na referência o global é roxo no painel e ciano no modelo e na prévia (tudo que começa com "sequencial")
const hexOf = (t: string) => TONE[t === "{seq_global}" ? "cyan" : toneOf(t)].hex;
const chip = (label: string, key: string, icon: Chip["icon"]): Chip => ({ label, token: `{${key}}`, icon });
// ícones tabler da referência, um por chip (datas: calendar; partes de data e "Dados": database)
const GROUPS: { title: string; chips: Chip[] }[] = [
  { title: "Conta", chips: [chip("Conta (Nome)", "conta", IconUser), chip("Conta (Apelido)", "apelido", IconTag), chip("Conta (ID)", "conta_id", IconFingerprint)] },
  {
    title: "Campanha",
    chips: [chip("Orçamento", "orcamento", IconCurrencyDollar), chip("Estrutura", "estrutura", IconSitemap), chip("Sequencial global", "seq_global", IconDatabase), chip("Pixel", "pixel", IconTarget), chip("Objetivo", "objetivo", IconTarget), chip("Página", "pagina", Facebook), chip("ID da Fila", "lote", IconHash), chip("País", "pais", IconDatabase), chip("Países", "paises", IconDatabase)],
  },
  // "Criativos" = todos os nomes ([N1][N2]); "Criativo" = o do anúncio. Catálogo e Conjunto de Produtos ficam de fora: os nomes não têm essas variáveis (só os parâmetros de URL, em expand.ts)
  { title: "Criativos", chips: [chip("Criativos", "criativos", IconStack2), chip("Criativo", "criativo", IconStack2)] },
];
// níveis da referência (no painel e nas listas); as demais valem em todos
const NIVEIS: Record<string, Level[]> = { "{orcamento}": ["campaign"], "{estrutura}": ["campaign"], "{seq_global}": ["campaign"], "{conjunto_n}": ["adset", "ad"], "{pagina}": ["ad"], "{criativo}": ["ad"] };
const noNivel = (level: Level) => (t: string) => !NIVEIS[t] || NIVEIS[t].includes(level);
// o global só é conhecido na criação: o chip fica sem valor (fundo transparente), como na referência
const SEM_AMOSTRA = new Set(["{seq_global}"]);
const SEQ = chip("Sequencial", "n", IconSortAscendingNumbers);
// "Campanha nº / Anúncio nº" só existem no AdsForge: ficam fora do painel (só nas listas)
const EXTRAS = [chip("Campanha nº", "campanha_n", IconHash), chip("Anúncio nº", "anuncio_n", IconHash)];
const INDICE_CONJUNTO = chip("Conjunto", "conjunto_n", IconLayoutGrid);
const DATA_PARTES = [chip("Ano", "ano", IconDatabase), chip("Ano 2dig", "ano2", IconDatabase), chip("Mês", "mes", IconDatabase), chip("Dia", "dia", IconDatabase)];
const HOJE_PARTES = [chip("Atual Ano", "hoje:AAAA", IconDatabase), chip("Atual Ano 2dig", "hoje:AA", IconDatabase), chip("Atual Mês", "hoje:MM", IconDatabase), chip("Atual Dia", "hoje:DD", IconDatabase), chip("Atual Hora", "hoje:HH", IconDatabase), chip("Atual Minuto", "hoje:mm", IconDatabase)];
const fmts = (prefix: "data" | "hoje", list: readonly string[]): Chip[] => list.map((f) => ({ ...chip(f, `${prefix}:${f}`, IconCalendar), fmt: true }));
const BR_US = [["BR (DD/MM)", DATE_FORMATS_BR], ["US (MM/DD)", DATE_FORMATS_US]] as const;
// formato de data entra como as partes, como na referência: {data:DD_MM_AA} -> {dia}_{mes}_{ano2}
const partes = (t: string) => {
  const [, p, f] = /^\{(data|hoje):(.*)\}$/.exec(t) ?? [];
  const k: Record<string, string> = p === "hoje" ? { AAAA: "{hoje:AAAA}", AA: "{hoje:AA}", MM: "{hoje:MM}", DD: "{hoje:DD}" } : { AAAA: "{ano}", AA: "{ano2}", MM: "{mes}", DD: "{dia}" };
  return f === undefined ? t : f.replace(/AAAA|AA|MM|DD/g, (x) => k[x]);
};
const ALL_CHIPS = [...GROUPS.flatMap((g) => g.chips), SEQ, INDICE_CONJUNTO, ...EXTRAS, chip("Data (DD/MM)", "data", IconCalendar), ...DATA_PARTES, ...fmts("data", [...DATE_FORMATS_BR, ...DATE_FORMATS_US]), ...HOJE_PARTES, ...fmts("hoje", [...DATE_FORMATS_BR, ...DATE_FORMATS_US])];
// ordem da lista do "{{" na referência; as só do AdsForge vêm depois
const ORDEM = ["{conta}", "{apelido}", "{conta_id}", "{criativos}", "{criativo}", "{orcamento}", "{estrutura}", "{n}", "{seq_global}", "{conjunto_n}", "{pixel}", "{objetivo}", "{pagina}", "{lote}", "{pais}", "{paises}"];
const ALL_TOKENS = [...new Set([...ORDEM, ...ALL_CHIPS.map((c) => c.token)])];
const INFO = new Map(ALL_CHIPS.map((c) => [c.token, c]));
// nome que a referência mostra nas listas (só exibição: o modelo continua com os tokens do AdsForge)
const CHAVE: Record<string, string> = { "{conta}": "conta_nome", "{apelido}": "conta_apelido", "{orcamento}": "budget", "{n}": "sequencial", "{seq_global}": "sequencial-global", "{lote}": "fila" };
const chave = (t: string) => CHAVE[t] ?? t.slice(1, -1);
// lista do </> da referência: Dados (o Sequencial por último), Data Programada e Data (Atual), sem os formatos de data
const TODAS: [string, string[]][] = [
  ["Dados", ["{conta}", "{apelido}", "{conta_id}", "{criativos}", "{criativo}", "{orcamento}", "{estrutura}", "{seq_global}", "{conjunto_n}", "{pixel}", "{objetivo}", "{pagina}", "{lote}", "{pais}", "{paises}", "{n}"]],
  ["Data Programada", DATA_PARTES.map((c) => c.token)],
  ["Data (Atual)", HOJE_PARTES.map((c) => c.token)],
];
const TOKEN_SPLIT = /(\{\w+(?::[^{}]*)?\})/;

// editor do modelo como o TipTap da referência: texto + fichas <span contenteditable=false data-token>; enquanto se digita o DOM é a fonte
const ZW = "\u200b"; // depois de uma ficha no fim o Chrome precisa de um texto para mostrar e receber o cursor
const TOKEN_FIM = /\{\w+(?::[^{}]*)?\}$/;
const serial = (n: Node): string =>
  n instanceof HTMLElement && n.dataset.token ? n.dataset.token
  : n.nodeType === Node.TEXT_NODE ? (n.nodeValue ?? "").replaceAll(ZW, "")
  : [...n.childNodes].map(serial).join("");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
// selo da referência: rounded-full px-3 py-1 12/600, fundo cor+18, borda cor+35; no hover fundo cor+25 e sombra; X de 16px que aparece no hover
const FICHA = "group/ficha inline-flex cursor-default select-none items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--c)_21%,transparent)] bg-[color-mix(in_oklab,var(--c)_9.4%,transparent)] px-3 py-1 align-middle text-xs font-semibold leading-none transition-all duration-150 hover:bg-[color-mix(in_oklab,var(--c)_14.5%,transparent)] hover:shadow-[0_1px_3px_0_color-mix(in_oklab,var(--c)_12.5%,transparent)]";
const FICHA_X = "-mr-0.5 ml-0.5 inline-flex size-4 cursor-pointer items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--c)_12.5%,transparent)] opacity-0 transition-all duration-150 hover:bg-[#ef444440] hover:text-[#ef4444] group-hover/ficha:opacity-100";
const fichaHtml = (t: string) =>
  `<span contenteditable="false" data-token="${esc(t)}" class="${FICHA}" style="--c:${hexOf(t)};color:${hexOf(t)}"><span>${esc(INFO.get(t)?.label ?? t.slice(1, -1).replace(/^x:/, ""))}</span>` +
  `<button type="button" tabindex="-1" data-x="" title="Remover variável" class="${FICHA_X}"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"></path></svg></button></span>`;
function desenha(el: HTMLElement, t: string) {
  const p = t.split(TOKEN_SPLIT);
  el.innerHTML = p.map((s, i) => (i % 2 ? fichaHtml(s) : esc(s))).join("") + (p.length > 1 && !p.at(-1) ? ZW : "");
}
// o DOM está como desenha() deixaria? (só fichas e texto sem token; ficha no fim seguida do \u200b)
const normal = (el: HTMLElement, v: string) =>
  [...el.childNodes].every((n) => (n instanceof HTMLElement ? !!n.dataset.token : n.nodeType === Node.TEXT_NODE && !TOKEN_SPLIT.test(n.nodeValue ?? ""))) &&
  (!TOKEN_FIM.test(v) || el.lastChild?.nodeValue === ZW);
// posição no modelo de um ponto do editor (a ficha conta o token inteiro)
const pos = (el: HTMLElement, node: Node, off: number) => { const r = document.createRange(); r.setStart(el, 0); r.setEnd(node, off); return serial(r.cloneContents()).length; };
function caretAt(el: HTMLElement, k: number) {
  const s = getSelection();
  if (!s) return;
  let acc = 0;
  for (const [i, n] of [...el.childNodes].entries()) {
    const len = serial(n).length;
    if (n.nodeType === Node.TEXT_NODE && k <= acc + len) return s.collapse(n, n.nodeValue === ZW ? 1 : k - acc);
    acc += len;
    if (k <= acc && n.nextSibling?.nodeType !== Node.TEXT_NODE) return s.collapse(el, i + 1);
  }
  s.collapse(el, el.childNodes.length);
}
// presets prontos da referência (nível campanha)
const PRONTOS: Record<string, { name: string; tpl: string }> = {
  "pronto:completo": { name: "Completo", tpl: "[{apelido}][{orcamento}][{estrutura}][{ano2}_{mes}_{dia}]" },
  "pronto:conta-data": { name: "Conta + Data", tpl: "[{conta}][{ano2}_{mes}_{dia}]" },
  "pronto:simples": { name: "Simples", tpl: "[{orcamento}][{estrutura}][{ano2}_{mes}_{dia}]" },
};

// Label da referência: 10/500 maiúsculo com a entrelinha herdada (15px)
const rotulo = "text-[10px] font-medium uppercase text-muted-foreground";

// título de grupo: linha + texto 9px maiúsculo + linha
const Titulo = ({ title, className }: { title: string; className?: string }) => (
  <div className={cn("flex items-center gap-1.5", className)}>
    <span className="h-px flex-1 bg-border" />
    <h3 className="shrink-0 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/60">{title}</h3>
    <span className="h-px flex-1 bg-border" />
  </div>
);
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Titulo title={title} />
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

// variáveis de exemplo (primeira conta e primeiro criativo do wizard); usado no modal e na prévia do passo
export function previewVars(cfg: Draft, lk: Lookups, level: Level, seqStart: string, custom: Record<string, string>): NameVars {
    const first = cfg.accounts?.[0];
    const acc = lk.accounts.find((a) => a.id === first?.adAccountId);
    const media = lk.media.find((m) => m.id === cfg.creatives?.[0]);
    const start = cfg.schedule?.start ? new Date(cfg.schedule.start) : null;
    let estrutura = "1-1-1";
    try {
      const s = planShape(cfg as BulkConfig);
      if (s.length) estrutura = `${s.length}-${s.reduce((t, c) => t + c.adsets.length, 0)}-${s.reduce((t, c) => t + c.adsets.reduce((u, a) => u + a.ads.length, 0), 0)}`;
    } catch { /* rascunho incompleto */ }
    const countries = (cfg.targeting?.geo_locations as { countries?: string[] } | undefined)?.countries ?? [];
    const criativo = media ? media.name.replace(/\.[^.]+$/, "") : "Criativo";
    return {
      conta: acc?.name ?? "Conta", apelido: acc?.name ?? "Conta", conta_id: (acc?.fbId ?? "").replace(/\D/g, "").slice(-6) || "123456",
      data: start && !Number.isNaN(start.getTime()) ? start : new Date(), agora: new Date(),
      n: 1, campanha_n: 1, conjunto_n: level === "campaign" ? 0 : 1, anuncio_n: level === "ad" ? 1 : 0,
      // objetivo com o código da Meta, como na referência (o nome publicado sai de lib/bulk/expand.ts)
      // {criativos} como em lib/bulk/expand.ts: na campanha o nome puro, no conjunto e no anúncio entre colchetes
      criativo, criativos: level === "campaign" ? criativo : `[${criativo}]`, objetivo: cfg.objective ?? "OUTCOME_SALES", pais: countries[0] ?? "BR", paises: countries.join("-") || "BR",
      // fila e página só se conhecem na criação: exemplos da referência
      orcamento: cfg.budget?.mode ?? "CBO", estrutura, seq_global: 1, pixel: first?.pixelId ?? "", lote: "[ID da Fila]", pagina: "[Nome da Pagina]", seqStart, custom,
      timeZone: lk.fusoMembro, // a data do nome sai no fuso das Configurações, como no envio (lib/bulk/expand.ts)
    };
  }

export function NomenclaturaModal({ open, level, cfg, lk, onUse, onClose }: { open: boolean; level: Level; cfg: Draft; lk: Lookups; onUse: (n: NamingDraft) => void; onClose: () => void }) {
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  // modelo vazio no nível Anúncio abre com {criativo} (o nome do arquivo), como na referência
  const [tpl, setTpl] = useState(naming[level] || (level === "ad" ? "{criativo}" : ""));
  // o sequencial da referência começa em 01 (2 dígitos)
  const [seqStart, setSeqStart] = useState(naming.seqStart ?? "01");
  const [custom, setCustom] = useState<Record<string, string>>(naming.custom ?? {});
  const [presets, setPresets] = useState(() => lk.presets.filter((p) => p.kind === "naming").map((p) => ({ id: p.id, name: p.name, data: p.data })));
  const [presetId, setPresetId] = useState("");
  const [saving, setSaving] = useState<{ name: string } | null>(null);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hojeOpen, setHojeOpen] = useState(false);
  const [newVar, setNewVar] = useState<{ name: string; value: string } | null>(null);
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 20); // "Será usada como" da referência
  const [copied, setCopied] = useState(false);
  // lista de variáveis pelo "{{" digitado (no cursor, filha do Popup)
  const [ac, setAc] = useState<{ from: number; items: string[]; idx: number; top?: number; bottom?: number; left?: number; alt?: number } | null>(null);
  // lista do botão </> (popover): trecho do modelo que a variável escolhida substitui e o item realçado
  const [todas, setTodas] = useState<readonly [number, number] | null>(null);
  const [ativo, setAtivo] = useState(0);
  const popup = useRef<HTMLDivElement>(null);
  const ed = useRef<HTMLDivElement>(null);
  const cursor = useRef<number | null>(null); // onde pôr o cursor quando o modelo muda por fora da digitação
  const primeiro = useRef<HTMLDivElement>(null);

  const vars = useMemo(() => previewVars(cfg, lk, level, seqStart, custom), [cfg, lk, level, seqStart, custom]);

  const ex = (token: string) => renderName(token, vars).name;
  const out = renderName(tpl, vars);
  const chars = [...out.name].length;
  const lista = () => [...ALL_TOKENS.filter(noNivel(level)), ...Object.keys(custom).map((k) => `{x:${k}}`)];
  // as personalizadas (do AdsForge, que pede o valor) entram num grupo próprio no fim
  const todasGrupos = [...TODAS, ["Personalizadas", Object.keys(custom).map((k) => `{x:${k}}`)] as [string, string[]]].map(([g, l]) => [g, l.filter(noNivel(level))] as const).filter(([, l]) => l.length);
  const todasItens = todasGrupos.flatMap(([, l]) => l);

  // modelo -> editor quando muda por fora (ficha, lista, preset, Limpar); a digitação já deixa o DOM igual ao modelo
  useLayoutEffect(() => {
    const el = ed.current;
    if (!el) return;
    if (serial(el) !== tpl || !normal(el, tpl)) desenha(el, tpl);
    if (cursor.current != null) { el.focus(); caretAt(el, cursor.current); cursor.current = null; }
  }, [tpl]);
  const atual = () => (ed.current ? serial(ed.current) : tpl);
  const sel = () => {
    const el = ed.current, s = getSelection();
    if (!el || !s?.rangeCount || !el.contains(s.anchorNode)) return null;
    const r = s.getRangeAt(0);
    return [pos(el, r.startContainer, r.startOffset), pos(el, r.endContainer, r.endOffset)] as const;
  };

  function write(next: string, caret: number) {
    setAc(null);
    // modelo igual não dispara o efeito: o cursor vai direto (senão ficaria pendente para a próxima tecla)
    if (next === tpl && ed.current) return caretAt(ed.current, caret);
    cursor.current = caret;
    setTpl(next);
  }
  function insert(token: string) {
    const v = atual(), [a, b] = sel() ?? [v.length, v.length];
    write(v.slice(0, a) + token + v.slice(b), a + token.length);
  }
  function onInput(e: React.FormEvent<HTMLDivElement>) {
    const el = e.currentTarget, v = serial(el), k = sel()?.[1] ?? v.length;
    // token digitado vira ficha, como a regra de entrada do TipTap (nunca no meio da composição de um acento)
    if (!(e.nativeEvent as InputEvent).isComposing && !normal(el, v)) { desenha(el, v); caretAt(el, k); }
    setTpl(v);
    const m = /\{\{([\w:]*)$/.exec(v.slice(0, k)); // como na referência, a lista abre com "{{"
    const items = m ? lista().filter((t) => t.slice(1).startsWith(m[1]) || chave(t).startsWith(m[1])).slice(0, 8) : [];
    const s = getSelection(), p = popup.current, r = m && items.length && p && s?.rangeCount ? s.getRangeAt(0).getBoundingClientRect() : null;
    if (!m || !p || !r) return setAc(null);
    // coordenadas no Popup: só a borda dele corta a lista, não a rolagem da seção
    const c = p.getBoundingClientRect();
    setAc({ from: k - m[0].length, items, idx: 0, ...posListaVars({ x: c.left + p.clientLeft, y: c.top + p.clientTop, w: p.clientWidth, h: p.clientHeight }, r) });
  }
  function pick(token: string) {
    if (!ac) return;
    const v = atual(), b = Math.max(sel()?.[1] ?? v.length, ac.from);
    write(v.slice(0, ac.from) + token + v.slice(b), ac.from + token.length);
  }
  function escolheTodas(token: string) {
    if (!todas) return;
    const v = atual(), [a, b] = todas;
    setTodas(null);
    write(v.slice(0, a) + token + v.slice(b), a + token.length);
  }
  function teclasTodas(e: React.KeyboardEvent<HTMLDivElement>) {
    const n = todasItens.length;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
      e.preventDefault();
      const i = (ativo + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      e.currentTarget.querySelectorAll("[role=option]")[i]?.scrollIntoView({ block: "nearest" });
      setAtivo(i);
    } else if (e.key === "Enter" && todasItens[ativo]) { e.preventDefault(); escolheTodas(todasItens[ativo]); }
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (ac) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const idx = (ac.idx + (e.key === "ArrowDown" ? 1 : ac.items.length - 1)) % ac.items.length;
        popup.current?.querySelectorAll("ul[aria-label=Variáveis] li")[idx]?.scrollIntoView({ block: "nearest" }); // o item realçado nunca fica escondido; o mouse realça por mousemove, que essa rolagem não dispara
        return setAc({ ...ac, idx });
      }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); return pick(ac.items[ac.idx]); }
      // Esc segue para a janela: com a lista do "{{" aberta ela fecha a janela, como na referência
    }
    if (e.key === "Enter") return e.preventDefault(); // nome de uma linha só, como na referência
    if (e.key !== "Backspace") return;
    // Backspace logo depois de uma ficha devolve o token em texto sem o "}", para editar, como na referência
    const s = sel(), v = atual();
    if (s && s[0] === s[1] && TOKEN_FIM.test(v.slice(0, s[0]))) { e.preventDefault(); write(v.slice(0, s[0] - 1) + v.slice(s[0]), s[0] - 1); }
  }
  // copiar, recortar e colar levam o modelo ({conta}), não os rótulos das fichas
  function copia(e: React.ClipboardEvent, corta?: boolean) {
    const s = sel(), v = atual();
    if (!s || s[0] === s[1]) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", v.slice(s[0], s[1]));
    if (corta) write(v.slice(0, s[0]) + v.slice(s[1]), s[0]);
  }
  function cola(e: React.ClipboardEvent) {
    e.preventDefault();
    const t = e.clipboardData.getData("text/plain").replace(/\s*[\r\n]+\s*/g, " "), v = atual(), [a, b] = sel() ?? [v.length, v.length];
    write(v.slice(0, a) + t + v.slice(b), a + t.length);
  }
  // X da ficha (aparece no hover) tira a variável
  function tiraFicha(e: React.MouseEvent<HTMLDivElement>) {
    const el = e.currentTarget, f = (e.target as Element).closest("[data-x]")?.parentElement, i = f ? [...el.childNodes].indexOf(f) : -1;
    if (!f || i < 0) return;
    e.preventDefault();
    const v = atual(), a = pos(el, el, i);
    write(v.slice(0, a) + v.slice(a + (f.dataset.token ?? "").length), a);
  }

  const data = (): NamingDraft => ({
    ...naming, [level]: tpl,
    ...(seqStart && seqStart !== "1" ? { seqStart } : { seqStart: undefined }),
    custom: Object.keys(custom).length ? custom : undefined,
  });
  const loadPreset = (id: string) => {
    setPresetId(id);
    if (PRONTOS[id]) return setTpl(PRONTOS[id].tpl);
    const d = presets.find((p) => p.id === id)?.data as Partial<NamingDraft> | undefined;
    if (!d) return;
    if (d[level]) setTpl(d[level]!);
    setSeqStart(d.seqStart ?? "1");
    setCustom(d.custom ?? {});
  };
  async function save(overwrite: boolean) {
    if (!saving) return;
    setBusy(true);
    const d = data();
    const r = await salvarNamingPreset({ id: overwrite ? presetId : undefined, name: saving.name, data: { campaign: d.campaign || tpl, adset: d.adset || tpl, ad: d.ad || tpl, ...(d.seqStart ? { seqStart: d.seqStart } : {}), ...(d.custom ? { custom: d.custom } : {}) } });
    setBusy(false);
    if (!r.ok) return setSaveMsg({ ok: false, text: r.error });
    const entry = { id: r.id, name: r.name, data: { ...d } as Record<string, unknown> };
    setPresets((l) => (l.some((p) => p.id === r.id) ? l.map((p) => (p.id === r.id ? entry : p)) : [...l, entry]));
    setPresetId(r.id);
    setSaving(null);
    setSaveMsg({ ok: true, text: "Preset salvo." });
  }
  const addVar = () => {
    if (!newVar || !/^[a-z0-9_]{1,20}$/.test(slug(newVar.name))) return;
    setCustom({ ...custom, [slug(newVar.name)]: newVar.value });
    setNewVar(null);
  };
  // "Copiar" da referência: a lista de variáveis com o valor atual de cada uma
  const copiarVariaveis = () => {
    const txt = "Variáveis disponíveis para nomenclatura:\n\n" + ALL_CHIPS.map((c) => `${c.token} - ${c.label} (atual: ${ex(c.token) || "—"})`).join("\n");
    void copyText(txt, "Variáveis copiadas!").then((ok) => { if (!ok) return; setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };
  // por nível, como na referência (NIVEIS)
  const grupos = GROUPS.map((g) => ({ ...g, chips: g.chips.filter((c) => noNivel(level)(c.token)) }));

  // chip da referência: ícone 12px + rótulo + valor 10px mono (até 15 letras + "..."); sem valor, fundo transparente a 80%;
  // formato de data = valor + selo vermelho (10px, gap 6, entra como as partes)
  const chipEl = (c: Chip, example?: string) => {
    const v = SEM_AMOSTRA.has(c.token) ? "" : example ?? ex(c.token);
    const tone = TONE[toneOf(c.token)];
    return (
      <button key={c.token} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c.fmt ? partes(c.token) : c.token)}
        className={cn("inline-flex max-w-full cursor-pointer items-center rounded-[8px] border px-2 py-1 text-left font-medium transition-all duration-150 hover:scale-[1.02] hover:ring-1 active:scale-[0.98]",
          c.fmt ? cn("gap-1.5 text-[10px]", tone.fmt) : cn("gap-1 text-xs", tone.chip, c !== SEQ && "hover:shadow-sm", !v && "bg-transparent opacity-80"))}>
        {c.fmt ? (
          <>
            <span className="font-mono">{v || "—"}</span>
            <span className="inline-flex h-3.5 shrink-0 items-center justify-center overflow-hidden whitespace-nowrap rounded-full border border-transparent bg-[rgb(234,81,83)] px-1 font-mono text-[9px] text-white opacity-60">{c.label}</span>
          </>
        ) : (
          <>
            <c.icon className="size-3 shrink-0 opacity-70" />
            <span>{c.label}</span>
            {v && <span className="font-mono text-[10px] opacity-60">{v.length > 15 ? `${v.slice(0, 15)}...` : v}</span>}
          </>
        )}
      </button>
    );
  };
  // BR (DD/MM) e US (MM/DD): rótulo 9px em linha e os formatos a 4px
  const blocos = (prefix: "data" | "hoje") => BR_US.map(([rot, list]) => (
    <div key={rot} className="space-y-1">
      <span className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground/50">{rot}</span>
      <div className="flex flex-wrap gap-1">{fmts(prefix, list).map((c) => chipEl(c))}</div>
    </div>
  ));
  // prontos (só campanha) + salvos, num grupo só: "PRESETS PARA CAMPANHA"
  const opcoes = [...(level === "campaign" ? Object.entries(PRONTOS).map(([k, p]) => [k, p.name] as const) : []), ...presets.map((p) => [p.id, p.name] as const)];
  const listaVars = ac && (
    <ul role="listbox" aria-label="Variáveis" onMouseDown={(e) => e.preventDefault()} style={{ top: ac.top, bottom: ac.bottom, left: ac.left, maxHeight: ac.alt }} className="absolute z-10 max-h-[320px] w-[262px] overflow-auto rounded-[10px] border border-border bg-card py-1 shadow-xl">
      {ac.items.map((t, i) => {
        const c = INFO.get(t);
        return (
          <li key={t} role="option" aria-selected={i === ac.idx} onMouseDown={(e) => { e.preventDefault(); pick(t); }} onMouseMove={() => setAc((a) => a && a.idx !== i ? { ...a, idx: i } : a)}
            className={cn("flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm transition-colors", i === ac.idx ? "bg-accent text-accent-foreground" : "hover:bg-accent/50")}>
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: hexOf(t) }} />
            <span className="min-w-0 flex-1 truncate font-medium">{c?.label ?? t.slice(1, -1)}</span>
            <span className="ml-auto shrink-0 text-xs text-muted-foreground">{chave(t)}</span>
          </li>
        );
      })}
    </ul>
  );
  return (
    // Esc fecha a janela (com a lista do "{{" aberta também); com a do </> aberta o 1º Esc fecha só ela, como na referência (mesmo com o foco fora dela)
    <Dialog.Root open={open} onOpenChange={(o, d) => {
      if (o) return;
      if (todas && d.reason === "escape-key") { d.cancel(); return setTodas(null); }
      onClose();
    }}>
      <Dialog.Portal>
        {/* w-screen e 50vw: o Base UI reserva a barra de rolagem (scrollbar-gutter) e inset-0/left-1/2 ficariam 15px para a esquerda */}
        <Dialog.Backdrop className="fixed inset-y-0 left-0 z-50 w-screen bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        {/* janela da referência: até 1280 de largura, 85% da altura da tela, 24px em volta dos painéis, sem barra nem rodapé, variáveis à esquerda (o foco inicial cai em "Copiar"); abaixo de 1024 os painéis empilham */}
        <Dialog.Popup ref={popup} className="fixed left-[50vw] top-1/2 z-50 flex h-[90vh] w-full max-w-[calc(100%-1rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[14px] border border-border bg-background shadow-lg outline-none transition-[opacity,scale] duration-300 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:h-[85vh] sm:max-w-[calc(100%-2rem)] sm:p-6 md:max-w-4xl lg:max-w-7xl">
          {/* nome acessível da referência; "Nomenclatura" fica só como texto visível */}
          <Dialog.Title className="sr-only">Gerador de Nomenclatura - {LEVEL_LABEL[level]}</Dialog.Title>
          <Dialog.Description className="sr-only">Gere nomes padronizados para seus/suas {PLURAL[level]}</Dialog.Description>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          <aside aria-label="Variáveis" className="max-h-[40vh] w-full shrink-0 space-y-4 overflow-y-auto border-b border-border bg-muted/30 p-5 lg:max-h-none lg:w-72 lg:border-b-0 lg:border-r xl:w-80">
            <div className="flex items-center justify-between">
              <h3 className={rotulo}>Variáveis</h3>
              <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 border-0 text-xs" onClick={copiarVariaveis}>{copied ? <Check className="size-3" /> : <IconCopy className="size-3" />} {copied ? "Copiado!" : "Copiar"}</Button>
            </div>
            {/* "Dados" e os grupos de dados ficam a 10px um do outro */}
            <div className="space-y-2.5">
              <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground"><IconDatabase className="size-3" /> Dados</p>
              {grupos.map((g) => <Group key={g.title} title={g.title}>{g.chips.map((c) => chipEl(c))}</Group>)}
              {level !== "campaign" && <Group title="Índices">{chipEl(INDICE_CONJUNTO, renderName("{conjunto_n}", vars).name)}</Group>}
              <Group title="Sequencial">
                {chipEl(SEQ, `(${seqStart || "01"}+)`)}
                <label className="flex w-full items-center gap-2 pl-1">
                  <span className="shrink-0 text-[10px] font-medium text-cyan-600">Início:</span>
                  <input aria-label="Início do sequencial" inputMode="numeric" placeholder="01" className={cn(field, "h-6 w-16 text-center font-mono")} value={seqStart} onChange={(e) => setSeqStart(e.target.value.replace(/\D/g, "").slice(0, 9))} onBlur={() => !seqStart && setSeqStart("01")} />
                  <span className="font-mono text-[10px] text-muted-foreground">{[1, 2, 3].map((n) => renderName("{n}", { ...vars, n }).name).join(", ")}...</span>
                </label>
              </Group>
            </div>
            <div className="space-y-1.5">
              <Titulo title="Data Programada" />
              {blocos("data")}
              <div className="flex flex-wrap gap-1.5">{DATA_PARTES.map((c) => chipEl(c))}</div>
            </div>
            <div>
              {/* na referência as linhas deste título ficam com largura 0: o título fica à esquerda (6px) e a seta logo depois */}
              <button type="button" aria-expanded={hojeOpen} onClick={() => setHojeOpen(!hojeOpen)} className="flex w-full items-center justify-between">
                <span className="flex items-center gap-1.5 pl-1.5">
                  <span className="flex shrink-0 items-center gap-1.5 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/60">
                    <IconCalendar className="size-3" /> Data (Atual)
                    <span className="inline-flex h-3.5 shrink-0 items-center justify-center overflow-hidden whitespace-nowrap rounded-full border border-transparent bg-[rgb(234,81,83)] px-1 text-[9px] font-medium text-white">{HOJE_PARTES.length}</span>
                  </span>
                  <ChevronDown className={cn("ml-1.5 size-3 shrink-0 text-muted-foreground transition-transform duration-150", hojeOpen && "rotate-180")} />
                </span>
              </button>
              {hojeOpen && (
                <div className="pt-1.5">
                  <div className="mb-1.5 space-y-1.5">{blocos("hoje")}</div>
                  <div className="flex flex-wrap gap-1.5">{HOJE_PARTES.map((c) => chipEl(c))}</div>
                </div>
              )}
            </div>
            {/* na referência o título fica solto (pt-1) e "Criar Variável" vem 16px abaixo, como ficha tracejada */}
            <Titulo title="Personalizadas" className="pt-1" />
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(custom).map(([k, v]) => (
                <span key={k} className="flex items-center gap-1">
                  {chipEl({ label: k, token: `{x:${k}}`, icon: IconHash }, v)}
                  <button type="button" aria-label={`Remover ${k}`} className="text-muted-foreground hover:text-destructive" onClick={() => setCustom(Object.fromEntries(Object.entries(custom).filter(([n]) => n !== k)))}><X className="size-3.5" /></button>
                </span>
              ))}
              <button type="button" onClick={() => setNewVar({ name: "", value: "" })} className="inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-dashed border-muted-foreground/30 px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-orange-500/50 hover:bg-orange-500/5 hover:text-orange-600"><IconPlus className="size-3" /><span>Criar Variável</span></button>
              {/* "Criar Variável Personalizada" abre uma 2ª janela, como na referência (o valor continua sendo pedido: o AdsForge troca a variável por ele) */}
              <Interna open={!!newVar} onClose={() => setNewVar(null)} title="Criar Variável Personalizada" desc="Crie uma variável para usar nos seus padrões de nomenclatura">
                <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); addVar(); }}>
                  <label className="grid gap-2 text-sm font-medium">Nome da variável
                    <input autoFocus placeholder="Digite aqui" maxLength={20} className={cn(field, "w-full font-normal")} value={newVar?.name ?? ""} onChange={(e) => newVar && setNewVar({ ...newVar, name: e.target.value })} />
                  </label>
                  {newVar?.name && <p className="text-xs text-muted-foreground">Será usada como: <span className="font-mono">{`{x:${slug(newVar.name)}}`}</span></p>}
                  <label className="grid gap-2 text-sm font-medium">Valor
                    <input placeholder="Valor que entra no nome" maxLength={100} className={cn(field, "w-full font-normal")} value={newVar?.value ?? ""} onChange={(e) => newVar && setNewVar({ ...newVar, value: e.target.value })} />
                  </label>
                  <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setNewVar(null)}>Cancelar</Button><Button type="submit" disabled={!newVar?.name.trim()}>Criar</Button></div>
                </form>
              </Interna>
            </div>
          </aside>

          <section className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
            {/* 30px: a altura que o botão "Ver Tutorial" dá ao cabeçalho da referência (o AdsForge não tem o vídeo) */}
            <div className="flex min-h-[30px] items-center gap-2 pr-8">
              <IconWand className="size-5 text-primary" />
              <h2 className="text-[16px] font-semibold">Nomenclatura</h2>
              <span className="rounded-full border border-transparent bg-[rgb(234,81,83)] px-1.5 py-0.5 text-[10px] font-medium text-white">{LEVEL_LABEL[level]}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* sem preset escolhido a lista abre com o 1º item realçado, como o Select da referência */}
              <S.Root items={Object.fromEntries(opcoes)} value={presetId || null} onValueChange={(v) => { if (v != null) loadPreset(String(v)); }} onOpenChange={(o) => { if (o && !presetId) requestAnimationFrame(() => primeiro.current?.focus()); }}>
                <S.Trigger aria-label="Preset de nomenclatura" className={cn(field, "inline-flex w-[180px] cursor-pointer items-center justify-between gap-2 py-2 text-left leading-5 hover:bg-input/50 data-[popup-open]:pointer-events-none")}>
                  <S.Value placeholder="Preset" className="min-w-0 truncate data-[placeholder]:text-muted-foreground" />
                  <S.Icon className="shrink-0 text-muted-foreground"><ChevronDown className="size-4 opacity-50" /></S.Icon>
                </S.Trigger>
                <S.Portal>
                  {/* mesmo popper do Select da casa: 4px abaixo, 2px mais largo que o gatilho, sombra md */}
                  <S.Positioner sideOffset={4} collisionPadding={{ top: 6, bottom: 6, left: 10, right: 10 }} alignItemWithTrigger={false} className="z-[70] outline-none">
                    <S.Popup className="max-h-[var(--available-height)] min-w-[calc(var(--anchor-width)+2px)] origin-[var(--transform-origin)] overflow-y-auto rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[side=top]:data-[starting-style]:translate-y-2">
                      <S.List>
                        {opcoes.length ? (
                          <S.Group>
                            <S.GroupLabel className="px-2 py-1 text-[10px] font-medium uppercase text-muted-foreground">Presets para {LEVEL_LABEL[level].toLowerCase()}</S.GroupLabel>
                            {opcoes.map(([id, nome], i) => (
                              <S.Item key={id} ref={i ? undefined : primeiro} value={id} className="relative flex w-full cursor-pointer items-center rounded-[6px] py-1.5 pr-8 pl-2 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground">
                                <S.ItemText>{nome}</S.ItemText>
                                <S.ItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center text-muted-foreground"><Check className="size-4 shrink-0" /></S.ItemIndicator>
                              </S.Item>
                            ))}
                          </S.Group>
                        ) : <p className="px-2 py-1.5 text-xs text-muted-foreground">Nenhum preset salvo</p>}
                      </S.List>
                    </S.Popup>
                  </S.Positioner>
                </S.Portal>
              </S.Root>
              {/* Salvar 80×32 (desabilitado sem modelo) e Limpar 88×32 só com modelo, como na referência */}
              <Button type="button" variant="outline" className="h-8 gap-1.5 px-2.5" disabled={!tpl.trim()} onClick={() => { setSaveMsg(null); setSaving({ name: presets.find((p) => p.id === presetId)?.name ?? "" }); }}><IconDeviceFloppy className="size-3.5" /> Salvar</Button>
              {tpl && <Button type="button" variant="ghost" className="h-8 gap-1.5 border-0 px-2.5 text-muted-foreground" onClick={() => { write("", 0); setPresetId(""); setSeqStart("01"); }}><IconTrash className="mr-1 size-3.5" /> Limpar</Button>}
            </div>
            {/* "Salvar Preset" numa 2ª janela, como na referência ("Sobrescrever" é do AdsForge: só com um preset salvo escolhido) */}
            <Interna open={!!saving} onClose={() => !busy && setSaving(null)} title="Salvar Preset" desc="Dê um nome para este padrão">
              <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (saving?.name.trim()) void save(false); }}>
                <input autoFocus aria-label="Nome do preset" placeholder="Nome do preset" maxLength={80} className={cn(field, "w-full")} value={saving?.name ?? ""} onChange={(e) => setSaving({ name: e.target.value })} />
                <div className="break-all rounded-[4px] bg-muted/50 p-2 font-mono text-xs">{tpl}</div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" disabled={busy} onClick={() => setSaving(null)}>Cancelar</Button>
                  {presetId && !PRONTOS[presetId] && <Button type="button" variant="outline" disabled={busy || !saving?.name.trim()} onClick={() => void save(true)}>Sobrescrever</Button>}
                  <Button type="submit" disabled={busy || !saving?.name.trim()}>Salvar</Button>
                </div>
              </form>
            </Interna>
            {saveMsg && <p role={saveMsg.ok ? "status" : "alert"} className={cn("text-xs", saveMsg.ok ? "text-muted-foreground" : "text-destructive")}>{saveMsg.text}</p>}

            <div className="space-y-2">
              <label id="nom-modelo" className={cn(rotulo, "block")}>Template</label>
              <div className="relative">
                {/* caixa e editor da referência: ui-monospace 14/21, padding 8 40 8 12, mín. 80px; Enter não quebra linha */}
                <div className="rounded-[8px] border border-input shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                  <div
                    ref={(el) => { ed.current = el; if (el && !el.childNodes.length && tpl) desenha(el, tpl); }}
                    role="textbox" aria-labelledby="nom-modelo" contentEditable spellCheck={false}
                    onInput={onInput} onKeyDown={onKeyDown} onMouseDown={tiraFicha} onCopy={(e) => copia(e)} onCut={(e) => copia(e, true)} onPaste={cola} onBlur={() => setTimeout(() => setAc(null), 150)}
                    className="min-h-20 w-full whitespace-break-spaces break-words py-2 pl-3 pr-10 font-[ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] text-[14px] leading-[1.5] outline-none"
                  />
                </div>
                {/* </> da referência: popover de 280px alinhado à direita do botão e 4px abaixo, 499px de altura (menos se a tela não deixar); 1º item realçado; a variável entra onde estava o cursor */}
                <Popover.Root open={!!todas} onOpenChange={(o) => { setAtivo(0); setTodas(o ? (sel() ?? [atual().length, atual().length]) : null); }}>
                  <Popover.Trigger aria-label="Ver variáveis" onMouseDown={(e) => e.preventDefault()} className="absolute right-2 top-2 cursor-pointer rounded-[4px] p-1.5 transition-colors hover:bg-muted"><IconCode className="size-4 text-muted-foreground" /></Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Positioner side="bottom" align="end" sideOffset={4} className="z-[70]">
                      <Popover.Popup finalFocus={ed} role="listbox" aria-label="Variáveis" aria-activedescendant={`nom-todas-${ativo}`} onKeyDown={teclasTodas}
                        className="max-h-[min(499px,var(--available-height))] w-[280px] max-w-[var(--available-width)] origin-[var(--transform-origin)] overflow-y-auto rounded-[8px] border border-border bg-card text-card-foreground shadow-md outline-none transition-[opacity,scale] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
                        {todasGrupos.map(([g, l]) => (
                          <div key={g} role="group" aria-label={g} className="p-1">
                            <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{g}</p>
                            {l.map((t) => {
                              const i = todasItens.indexOf(t), Icone = INFO.get(t)?.icon ?? IconHash, v = SEM_AMOSTRA.has(t) ? "" : ex(t);
                              return (
                                <div key={t} id={`nom-todas-${i}`} role="option" aria-selected={i === ativo} onMouseDown={(e) => e.preventDefault()} onClick={() => escolheTodas(t)} onMouseMove={() => i !== ativo && setAtivo(i)}
                                  className={cn("flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm", i === ativo && "bg-accent text-accent-foreground")}>
                                  {/* ícone 14px na cor da variável; valor no selo vermelho; a chave como a referência mostra */}
                                  <span aria-hidden className="shrink-0" style={{ color: hexOf(t) }}><Icone className="size-3.5" /></span>
                                  <span className="font-medium">{INFO.get(t)?.label ?? t.slice(3, -1)}</span>
                                  {v && <span className="min-w-0 truncate rounded-full border border-transparent bg-[rgb(234,81,83)] px-1.5 py-0.5 text-[10px] font-medium text-white">{v}</span>}
                                  <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">{`{{${chave(t)}}}`}</span>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </div>
              <p className="text-[10px] text-muted-foreground">Digite {"{{"} para ver variáveis</p>
            </div>

            <div className="flex-1 space-y-2">
              <h3 className={rotulo}>Pré-visualização</h3>
              {tpl ? (
                <div className="min-h-11 break-all rounded-[8px] border border-purple-300/50 bg-linear-to-br from-purple-50 to-blue-50 p-3 font-mono text-sm transition-colors dark:border-purple-700/50 dark:from-purple-950/30 dark:to-blue-950/30">
                  {/* cor (hex da referência) por variável em 600; uma variável que não resolve fica a 70%; acima do limite mostra o nome já encurtado */}
                  {out.truncated ? out.name : tpl.split(TOKEN_SPLIT).map((p, i) => { if (!(i % 2)) return p; const v = ex(p); return <span key={i} style={{ color: hexOf(p) }} className={cn("font-semibold", v === p && "opacity-70")}>{v}</span>; })}
                </div>
              ) : (
                <div className="min-h-11 rounded-[8px] border border-border bg-muted/30 p-3 font-mono text-sm text-muted-foreground/50 transition-colors">Digite seu padrão acima...</div>
              )}
              {tpl && (
                <p role="status" className={cn("text-right font-mono text-[10px] tabular-nums", out.truncated ? "text-destructive" : chars > 80 ? "text-[#fbbf24]" : "text-muted-foreground/60")}>
                  {/* o aviso de bytes é do AdsForge: acima de 400 bytes a Meta corta o nome */}
                  {out.truncated ? `Mais de ${MAX_NAME_BYTES} bytes: o nome será encurtado.` : `${chars} caracteres${chars > 80 ? ". Nomes longos podem truncar no Ads Manager" : ""}`}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-border pt-4">
              <Button type="button" className="h-10 gap-2 border-0 px-3" disabled={!tpl.trim()} onClick={() => { onUse(data()); onClose(); }}><IconCopy className="mr-1.5" /> Usar Template</Button>
            </div>
          </section>
          </div>
          {listaVars}
          <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 flex size-6 cursor-pointer items-center justify-center rounded-full bg-background/80 opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// 2ª janela por cima do gerador (Salvar Preset, Criar Variável): 512px, p-6, gap 16, raio 14, entra em 200 ms
function Interna({ open, onClose, title, desc, children }: { open: boolean; onClose: () => void; title: string; desc: string; children: React.ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-y-0 left-0 z-[60] w-screen bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-[50vw] top-1/2 z-[60] grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
          <div className="grid gap-2 pr-6">
            <Dialog.Title className="text-lg font-semibold leading-none">{title}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">{desc}</Dialog.Description>
          </div>
          {children}
          <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
