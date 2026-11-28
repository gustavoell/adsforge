"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Select as S } from "@base-ui/react/select";
import { Calendar, Check, ChevronDown, CircleDollarSign, Code, Copy, Crosshair, Database, Flag, Globe, Hash, ImageIcon, ListOrdered, Network, Plus, Save, Tag, Target, Trash2, User, Variable, Wand2, X, type LucideIcon } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DATE_FORMATS_BR, DATE_FORMATS_US, MAX_NAME_BYTES, renderName, type NameVars } from "@/lib/naming";
import { planShape, type BulkConfig } from "@/lib/bulk/schema";
import { cn } from "@/lib/utils";
import { salvarNamingPreset } from "../../presets/actions";
import type { Draft, Lookups } from "../types";
import { field } from "./ui";
import { copyText } from "@/lib/copy";

export type Level = "campaign" | "adset" | "ad";
export type NamingDraft = NonNullable<Draft["naming"]>;
const LEVEL_LABEL: Record<Level, string> = { campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };
const OBJ: Record<string, string> = { OUTCOME_SALES: "Vendas", OUTCOME_TRAFFIC: "Tráfego", OUTCOME_AWARENESS: "Reconhecimento", OUTCOME_LEADS: "Cadastros" };

type Chip = { label: string; token: string; icon: LucideIcon };
// cores da referência por grupo: chip (borda 50%, fundo 10%), selo no modelo e texto na prévia
type Tone = "blue" | "purple" | "green" | "amber" | "slate";
const TONE: Record<Tone, { chip: string; mark: string; text: string }> = {
  blue: { chip: "border-blue-500/50 bg-blue-500/10 text-blue-500 hover:ring-blue-500/40", mark: "bg-blue-500/15 text-blue-400", text: "text-blue-400" },
  purple: { chip: "border-purple-500/50 bg-purple-500/10 text-purple-500 hover:ring-purple-500/40", mark: "bg-purple-500/15 text-purple-400", text: "text-purple-400" },
  green: { chip: "border-[#4ade80]/50 bg-[#4ade80]/10 text-[#4ade80] hover:ring-[#4ade80]/40", mark: "bg-[#4ade80]/15 text-[#4ade80]", text: "text-[#4ade80]" },
  amber: { chip: "border-[#fbbf24]/30 bg-[#fbbf24]/5 text-[#fbbf24] hover:ring-[#fbbf24]/40", mark: "bg-[#fbbf24]/15 text-[#fbbf24]", text: "text-[#fbbf24]" },
  slate: { chip: "border-border bg-muted/40 text-foreground hover:ring-border", mark: "bg-white/10 text-foreground", text: "text-foreground" },
};
const toneOf = (t: string): Tone =>
  /^{(conta|apelido|conta_id|n|campanha_n|conjunto_n|anuncio_n)}$/.test(t) ? "blue"
  : /^{(orcamento|estrutura|seq_global|pixel|objetivo|lote|pais|paises)}$/.test(t) ? "purple"
  : t === "{criativo}" ? "green"
  : /^{(data|hoje|ano|ano2|mes|dia)[}:]/.test(t) ? "amber"
  : "slate";
const chip = (label: string, key: string, icon: LucideIcon): Chip => ({ label, token: `{${key}}`, icon });
const GROUPS: { title: string; chips: Chip[] }[] = [
  { title: "Conta", chips: [chip("Conta (Nome)", "conta", User), chip("Conta (Apelido)", "apelido", Tag), chip("Conta (ID)", "conta_id", Hash)] },
  {
    title: "Campanha",
    chips: [chip("Orçamento", "orcamento", CircleDollarSign), chip("Estrutura", "estrutura", Network), chip("Sequencial global", "seq_global", ListOrdered), chip("Pixel", "pixel", Crosshair), chip("Objetivo", "objetivo", Target), chip("ID da Fila", "lote", Hash), chip("País", "pais", Flag), chip("Países", "paises", Globe)],
  },
  { title: "Criativos", chips: [chip("Criativos", "criativo", ImageIcon)] },
];
// "Campanha nº / Anúncio nº" só existem no AdsForge; nos níveis Conjunto e Anúncio o nº do conjunto fica no grupo "Índices", como na referência
const SEQ = [chip("Sequencial (01+)", "n", ListOrdered), chip("Campanha nº", "campanha_n", Hash), chip("Conjunto nº", "conjunto_n", Hash), chip("Anúncio nº", "anuncio_n", Hash)];
const INDICE_CONJUNTO = chip("Conjunto", "conjunto_n", Hash);
const DATA_PARTES = [chip("Ano", "ano", Calendar), chip("Ano 2dig", "ano2", Calendar), chip("Mês", "mes", Calendar), chip("Dia", "dia", Calendar)];
const fmts = (prefix: "data" | "hoje", list: readonly string[]) => list.map((f) => chip(f, `${prefix}:${f}`, Calendar));
const HOJE = fmts("hoje", [...DATE_FORMATS_BR, ...DATE_FORMATS_US]);
const ALL_CHIPS = [...GROUPS.flatMap((g) => g.chips), ...SEQ, chip("Data (DD/MM)", "data", Calendar), ...DATA_PARTES, ...fmts("data", [...DATE_FORMATS_BR, ...DATE_FORMATS_US]), ...HOJE];
const ALL_TOKENS = ALL_CHIPS.map((c) => c.token);
const INFO = new Map(ALL_CHIPS.map((c) => [c.token, c]));
// presets prontos da referência (nível campanha)
const PRONTOS: Record<string, { name: string; tpl: string }> = {
  "pronto:completo": { name: "Completo", tpl: "[{apelido}][{orcamento}][{estrutura}][{ano2}_{mes}_{dia}]" },
  "pronto:conta-data": { name: "Conta + Data", tpl: "[{conta}][{ano2}_{mes}_{dia}]" },
  "pronto:simples": { name: "Simples", tpl: "[{orcamento}][{estrutura}][{ano2}_{mes}_{dia}]" },
};

const TOKEN_SPLIT = /(\{\w+(?::[^{}]*)?\})/;
const rotulo = "text-[10px] font-medium uppercase text-muted-foreground";

// título de grupo: linha + texto 9px maiúsculo + linha
function Group({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="h-px flex-1 bg-border" />
        <h3 className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground/60">{title}</h3>
        <span className="h-px flex-1 bg-border" />
        {right}
      </div>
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
    return {
      conta: acc?.name ?? "Conta", apelido: acc?.name ?? "Conta", conta_id: (acc?.fbId ?? "").replace(/\D/g, "").slice(-6) || "123456",
      data: start && !Number.isNaN(start.getTime()) ? start : new Date(), agora: new Date(),
      n: 1, campanha_n: 1, conjunto_n: level === "campaign" ? 0 : 1, anuncio_n: level === "ad" ? 1 : 0,
      criativo: media ? media.name.replace(/\.[^.]+$/, "") : "Criativo", objetivo: OBJ[cfg.objective ?? "OUTCOME_SALES"], pais: countries[0] ?? "BR", paises: countries.join("+") || "BR",
      orcamento: cfg.budget?.mode ?? "CBO", estrutura, seq_global: 1, pixel: first?.pixelId ?? "", lote: "lote", seqStart, custom,
    };
  }

export function NomenclaturaModal({ open, level, cfg, lk, onUse, onClose }: { open: boolean; level: Level; cfg: Draft; lk: Lookups; onUse: (n: NamingDraft) => void; onClose: () => void }) {
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  // modelo vazio no nível Anúncio abre com {criativo} (o nome do arquivo), como na referência
  const [tpl, setTpl] = useState(naming[level] || (level === "ad" ? "{criativo}" : ""));
  const [seqStart, setSeqStart] = useState(naming.seqStart ?? "1");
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
  // lista de variáveis: pelo "{" digitado ou pelo botão </> (all = todas, presa à direita)
  const [ac, setAc] = useState<{ from: number; items: string[]; idx: number; all?: boolean } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);

  const vars = useMemo(() => previewVars(cfg, lk, level, seqStart, custom), [cfg, lk, level, seqStart, custom]);

  const ex = (token: string) => renderName(token, vars).name;
  const out = renderName(tpl, vars);
  const chars = [...out.name].length;

  function write(next: string, caret: number) {
    setTpl(next);
    setAc(null);
    requestAnimationFrame(() => { ta.current?.focus(); ta.current?.setSelectionRange(caret, caret); });
  }
  function insert(token: string) {
    const el = ta.current;
    const a = el?.selectionStart ?? tpl.length, b = el?.selectionEnd ?? tpl.length;
    write(tpl.slice(0, a) + token + tpl.slice(b), a + token.length);
  }
  function onChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value, pos = e.target.selectionStart;
    setTpl(v);
    const m = /\{\{([\w:]*)$/.exec(v.slice(0, pos)); // como na referência, a lista abre com "{{"
    const customTokens = Object.keys(custom).map((k) => `{x:${k}}`);
    const items = m ? [...ALL_TOKENS, ...customTokens].filter((t) => t.slice(1).startsWith(m[1])).slice(0, 8) : [];
    setAc(m && items.length ? { from: pos - m[0].length, items, idx: 0 } : null);
  }
  function pick(token: string) {
    const pos = ta.current?.selectionStart ?? tpl.length;
    if (ac) write(tpl.slice(0, ac.from) + token + tpl.slice(pos), ac.from + token.length);
  }
  function openAll() {
    if (ac?.all) return setAc(null);
    const el = ta.current;
    el?.focus();
    setAc({ from: el?.selectionStart ?? tpl.length, items: [...ALL_TOKENS, ...Object.keys(custom).map((k) => `{x:${k}}`)], idx: 0, all: true });
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (!ac) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAc({ ...ac, idx: (ac.idx + (e.key === "ArrowDown" ? 1 : ac.items.length - 1)) % ac.items.length }); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(ac.items[ac.idx]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setAc(null); } // fecha só a lista, não a janela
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
  const seqChips = level === "campaign" ? SEQ : SEQ.filter((c) => c.token !== "{conjunto_n}");

  // chip da referência: ícone 12px + rótulo + valor em mono; datas = valor âmbar + selo vermelho do formato
  const chipEl = (c: Chip, example?: string) => (
    <button key={c.token} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c.token)} title={c.token}
      className={cn("inline-flex max-w-full items-center gap-1 rounded-[8px] border px-2 py-1 text-left text-xs font-medium transition-all duration-150 hover:scale-[1.02] hover:shadow-sm hover:ring-1 active:scale-[0.98]", TONE[toneOf(c.token)].chip)}>
      {/^{(data|hoje):/.test(c.token) ? (
        <>
          <span className="font-mono text-[10px]">{(example ?? ex(c.token)) || "—"}</span>
          <span className="rounded bg-[rgb(234,81,83)]/80 px-1 font-mono text-[9px] text-white">{c.label}</span>
        </>
      ) : (
        <>
          <c.icon className="size-3 shrink-0 opacity-70" />
          <span>{c.label}</span>
          <span className="max-w-[7rem] truncate font-mono text-[10px] opacity-60">{(example ?? ex(c.token)) || "—"}</span>
        </>
      )}
    </button>
  );
  // prontos (só campanha) + salvos, num grupo só: "PRESETS PARA CAMPANHA"
  const opcoes = [...(level === "campaign" ? Object.entries(PRONTOS).map(([k, p]) => [k, p.name] as const) : []), ...presets.map((p) => [p.id, p.name] as const)];
  return (
    <Dialog.Root open={open} onOpenChange={(o, d) => {
      if (o) return;
      if (d.reason === "escape-key" && ac) return setAc(null); // Esc fecha só a lista de variáveis
      onClose();
    }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-300 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        {/* janela da referência: 1280×765, sem barra nem rodapé, variáveis à esquerda (o foco inicial cai em "Copiar"); abaixo de 1024 vira tela cheia com as variáveis em cima */}
        <Dialog.Popup className="fixed z-50 flex flex-col overflow-hidden border border-border bg-background shadow-lg outline-none transition-[opacity,scale] duration-300 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 max-lg:inset-0 lg:left-1/2 lg:top-1/2 lg:h-[min(765px,calc(100vh-2rem))] lg:w-[calc(100%-2rem)] lg:max-w-[1280px] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:flex-row lg:rounded-[14px]">
          <aside aria-label="Variáveis" className="max-h-[40vh] w-full shrink-0 space-y-4 overflow-y-auto border-b border-border bg-muted/30 p-5 lg:max-h-none lg:w-72 lg:border-b-0 lg:border-r xl:w-80">
            <div className="flex items-center justify-between">
              <h3 className={rotulo}>Variáveis</h3>
              <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={copiarVariaveis}>{copied ? <Check className="size-3" /> : <Copy className="size-3" />} {copied ? "Copiado!" : "Copiar"}</Button>
            </div>
            <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground"><Database className="size-3" /> Dados</p>
            {GROUPS.map((g) => <Group key={g.title} title={g.title}>{g.chips.map((c) => chipEl(c))}</Group>)}
            {level !== "campaign" && <Group title="Índices">{chipEl(INDICE_CONJUNTO, "01")}</Group>}
            <Group title="Sequencial">
              {seqChips.map((c) => chipEl(c))}
              <label className="flex w-full items-center gap-2 text-[10px] text-muted-foreground">Início:
                <input aria-label="Início do sequencial" inputMode="numeric" className="h-6 w-16 rounded-[8px] border border-input bg-input/30 px-3 text-[14px] text-foreground outline-none focus-visible:border-ring" value={seqStart} onChange={(e) => setSeqStart(e.target.value.replace(/\D/g, "").slice(0, 9))} onBlur={() => !seqStart && setSeqStart("1")} />
                <span className="font-mono">{[1, 2, 3].map((n) => renderName("{n}", { ...vars, n }).name).join(", ")}...</span>
              </label>
            </Group>
            <Group title="Data programada">
              <p className="w-full text-[10px] text-muted-foreground">BR (DD/MM)</p>
              {fmts("data", DATE_FORMATS_BR).map((c) => chipEl(c))}
              <p className="w-full text-[10px] text-muted-foreground">US (MM/DD)</p>
              {fmts("data", DATE_FORMATS_US).map((c) => chipEl(c))}
              {DATA_PARTES.map((c) => chipEl(c))}
            </Group>
            <div className="space-y-1.5">
              <button type="button" aria-expanded={hojeOpen} onClick={() => setHojeOpen(!hojeOpen)} className="flex w-full items-center gap-2">
                <span className="h-px flex-1 bg-border" />
                <span className="flex items-center gap-1 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/60">
                  <Calendar className="size-3" /> Data (atual)
                  <span className="flex h-3.5 items-center rounded-full bg-[rgb(234,81,83)] px-1 text-[9px] font-medium tabular-nums text-white">{HOJE.length}</span>
                  <ChevronDown className={cn("size-3 text-muted-foreground transition-transform duration-150", hojeOpen && "rotate-180")} />
                </span>
                <span className="h-px flex-1 bg-border" />
              </button>
              {hojeOpen && <div className="flex flex-wrap gap-1.5">{HOJE.map((c) => chipEl(c))}</div>}
            </div>
            <Group title="Personalizadas" right={<Button type="button" size="xs" variant="outline" onClick={() => setNewVar({ name: "", value: "" })}><Plus /> Criar Variável</Button>}>
              {Object.entries(custom).map(([k, v]) => (
                <span key={k} className="flex items-center gap-1">
                  {chipEl({ label: k, token: `{x:${k}}`, icon: Variable }, v)}
                  <button type="button" aria-label={`Remover ${k}`} className="text-muted-foreground hover:text-destructive" onClick={() => setCustom(Object.fromEntries(Object.entries(custom).filter(([n]) => n !== k)))}><X className="size-3.5" /></button>
                </span>
              ))}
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
            </Group>
          </aside>

          <section className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
            <div className="flex items-center gap-2 pr-8">
              <Wand2 className="size-5 text-primary" />
              <Dialog.Title className="text-[16px] font-semibold">Nomenclatura</Dialog.Title>
              <span className="rounded-full bg-[rgb(234,81,83)] px-2 py-0.5 text-[10px] font-medium text-white">{LEVEL_LABEL[level]}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <S.Root items={Object.fromEntries(opcoes)} value={presetId || null} onValueChange={(v) => { if (v != null) loadPreset(String(v)); }}>
                <S.Trigger aria-label="Preset de nomenclatura" className={cn(field, "inline-flex w-[180px] cursor-pointer items-center justify-between gap-2 text-left data-[popup-open]:border-ring")}>
                  <S.Value placeholder="Preset" className="min-w-0 truncate data-[placeholder]:text-muted-foreground" />
                  <S.Icon className="shrink-0 text-muted-foreground"><ChevronDown className="size-4 opacity-60" /></S.Icon>
                </S.Trigger>
                <S.Portal>
                  <S.Positioner sideOffset={5} alignItemWithTrigger={false} className="z-[70] outline-none">
                    <S.Popup className="max-h-[min(var(--available-height),320px)] min-w-[var(--anchor-width)] origin-[var(--transform-origin)] overflow-y-auto rounded-[8px] border border-border bg-card p-1 text-card-foreground outline-none transition-[opacity,scale,translate] duration-150 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
                      <S.List>
                        {opcoes.length ? (
                          <S.Group>
                            <S.GroupLabel className="px-2 py-1 text-[10px] font-medium uppercase text-muted-foreground">Presets para {LEVEL_LABEL[level].toLowerCase()}</S.GroupLabel>
                            {opcoes.map(([id, nome]) => (
                              <S.Item key={id} value={id} className="relative flex w-full cursor-pointer items-center rounded-[6px] py-1.5 pr-8 pl-2 text-[14px] outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground">
                                <S.ItemText>{nome}</S.ItemText>
                                <S.ItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center"><Check className="size-4" /></S.ItemIndicator>
                              </S.Item>
                            ))}
                          </S.Group>
                        ) : <p className="px-2 py-1.5 text-xs text-muted-foreground">Nenhum preset salvo</p>}
                      </S.List>
                    </S.Popup>
                  </S.Positioner>
                </S.Portal>
              </S.Root>
              <Button type="button" variant="outline" className="h-8 gap-1.5" onClick={() => { setSaveMsg(null); setSaving({ name: presets.find((p) => p.id === presetId)?.name ?? "" }); }}><Save /> Salvar</Button>
              <Button type="button" variant="ghost" className="h-8 gap-1.5 text-muted-foreground" onClick={() => { setTpl(""); setPresetId(""); setAc(null); ta.current?.focus(); }}><Trash2 /> Limpar</Button>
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

            <div className="space-y-1.5">
              <label htmlFor="nom-modelo" className={cn(rotulo, "block")}>Template</label>
              <div className="relative rounded-[8px] border border-input bg-background font-mono text-[14px] leading-6 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40">
                {/* camada colorida: define a altura e mostra o texto; a textarea por cima fica transparente (só o cursor) */}
                <div aria-hidden className="pointer-events-none min-h-20 whitespace-pre-wrap break-words py-2 pl-3 pr-10">
                  {tpl.split(TOKEN_SPLIT).map((p, i) => (i % 2 ? <mark key={i} className={cn("rounded-full", TONE[toneOf(p)].mark)}>{p}</mark> : p))}
                  {"​\n"}
                </div>
                <textarea
                  id="nom-modelo" ref={ta} value={tpl} onChange={onChange} onKeyDown={onKeyDown} onBlur={() => setTimeout(() => setAc(null), 150)} spellCheck={false}
                  className="absolute inset-0 size-full resize-none overflow-hidden whitespace-pre-wrap break-words bg-transparent py-2 pl-3 pr-10 text-transparent caret-foreground outline-none selection:bg-primary/30"
                />
                <button type="button" aria-label="Ver variáveis" aria-expanded={!!ac?.all} onMouseDown={(e) => e.preventDefault()} onClick={openAll} className="absolute right-2 top-2 rounded-[6px] p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><Code className="size-4" /></button>
                {ac && (
                  <ul role="listbox" aria-label="Variáveis" className={cn("absolute top-full z-10 mt-1 max-h-[320px] overflow-auto rounded-[10px] border border-border bg-card py-1 font-sans shadow-xl", ac.all ? "right-0 w-[280px]" : "left-2 w-[262px]")}>
                    {ac.items.map((t, i) => {
                      const c = INFO.get(t);
                      return (
                        <li key={t} role="option" aria-selected={i === ac.idx} title={ex(t) || undefined} onMouseDown={(e) => { e.preventDefault(); pick(t); }} className={cn("flex cursor-pointer items-center gap-2.5 px-3 py-2 text-[14px]", i === ac.idx ? "bg-accent" : "hover:bg-accent")}>
                          <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full bg-current", TONE[toneOf(t)].text)} />
                          <span className="min-w-0 flex-1 truncate font-medium">{c?.label ?? t.slice(1, -1)}</span>
                          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t.slice(1, -1)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">Digite {"{{"} para ver variáveis</p>
            </div>

            <div className="space-y-1.5">
              <h3 className={rotulo}>Pré-visualização</h3>
              {tpl ? (
                <div className="min-h-11 break-all rounded-[8px] border border-purple-500/50 bg-linear-to-r from-purple-950/30 to-blue-950/30 p-3 font-mono text-[14px]">
                  {/* cor por variável; acima do limite mostra o nome já encurtado */}
                  {out.truncated ? out.name : tpl.split(TOKEN_SPLIT).map((p, i) => (i % 2 ? <span key={i} className={TONE[toneOf(p)].text}>{ex(p)}</span> : p))}
                </div>
              ) : (
                <div className="rounded-[8px] border border-border bg-muted/30 p-3 text-[14px] text-muted-foreground">Digite seu padrão acima...</div>
              )}
              {tpl && (
                <p role="status" className={cn("text-right font-mono text-[10px] tabular-nums", out.truncated ? "text-destructive" : chars > 80 ? "text-[#fbbf24]" : "text-muted-foreground/60")}>
                  {/* o aviso de bytes é do AdsForge: acima de 400 bytes a Meta corta o nome */}
                  {out.truncated ? `Mais de ${MAX_NAME_BYTES} bytes: o nome será encurtado.` : `${chars} caracteres${chars > 80 ? ". Nomes longos podem truncar no Ads Manager" : ""}`}
                </p>
              )}
            </div>

            <div className="mt-auto flex justify-end">
              <Button type="button" className="h-10 gap-2 px-4" disabled={!tpl.trim()} onClick={() => { onUse(data()); onClose(); }}><Copy /> Usar Template</Button>
            </div>
          </section>
          <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 flex size-6 items-center justify-center rounded-full bg-background/80 opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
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
        <Dialog.Backdrop className="fixed inset-0 z-[60] bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-[60] grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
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
