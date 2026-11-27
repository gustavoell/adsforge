"use client";
import { ChevronDown, ChevronRight, Copy, Plus, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import { DATE_FORMATS_BR, DATE_FORMATS_US, MAX_NAME_BYTES, renderName, type NameVars } from "@/lib/naming";
import { planShape, type BulkConfig } from "@/lib/bulk/schema";
import { cn } from "@/lib/utils";
import { salvarNamingPreset } from "../../presets/actions";
import type { Draft, Lookups } from "../types";
import { field } from "./ui";
import { Select } from "@/components/app/select";
import { copyText } from "@/lib/copy";

export type Level = "campaign" | "adset" | "ad";
export type NamingDraft = NonNullable<Draft["naming"]>;
const LEVEL_LABEL: Record<Level, string> = { campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };
const OBJ: Record<string, string> = { OUTCOME_SALES: "Vendas", OUTCOME_TRAFFIC: "Tráfego", OUTCOME_AWARENESS: "Reconhecimento", OUTCOME_LEADS: "Cadastros" };

type Chip = { label: string; token: string };
// cor por grupo de variável (chip, destaque no modelo)
type Tone = "sky" | "violet" | "emerald" | "cyan" | "amber" | "slate";
const TONE: Record<Tone, string> = {
  sky: "border-sky-400/40 bg-sky-400/10 text-sky-300 hover:bg-sky-400/20",
  violet: "border-violet-400/40 bg-violet-400/10 text-violet-300 hover:bg-violet-400/20",
  emerald: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300 hover:bg-emerald-400/20",
  cyan: "border-cyan-400/40 bg-cyan-400/10 text-cyan-300 hover:bg-cyan-400/20",
  amber: "border-amber-400/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25",
  slate: "border-white/15 bg-white/5 text-foreground hover:bg-white/10",
};
const MARK: Record<Tone, string> = { sky: "bg-sky-400/30", violet: "bg-violet-400/30", emerald: "bg-emerald-400/30", cyan: "bg-cyan-400/30", amber: "bg-amber-400/30", slate: "bg-white/15" };
const toneOf = (t: string): Tone =>
  /^{(conta|apelido|conta_id)}$/.test(t) ? "sky"
  : /^{(orcamento|estrutura|seq_global|pixel|objetivo|lote|pais|paises)}$/.test(t) ? "violet"
  : t === "{criativo}" ? "emerald"
  : /^{(n|campanha_n|conjunto_n|anuncio_n)}$/.test(t) ? "cyan"
  : /^{(data|hoje|ano|ano2|mes|dia)/.test(t) ? "amber"
  : "slate";
const chip = (label: string, key: string): Chip => ({ label, token: `{${key}}` });
const GROUPS: { title: string; chips: Chip[] }[] = [
  { title: "Conta", chips: [chip("Nome", "conta"), chip("Apelido", "apelido"), chip("ID (6 dígitos)", "conta_id")] },
  {
    title: "Campanha",
    chips: [chip("Orçamento", "orcamento"), chip("Estrutura", "estrutura"), chip("Seq. global", "seq_global"), chip("Pixel", "pixel"), chip("Objetivo", "objetivo"), chip("ID do lote", "lote"), chip("País", "pais"), chip("Países", "paises")],
  },
  { title: "Criativos", chips: [chip("Criativo", "criativo")] },
];
const POSICAO = [chip("Campanha nº", "campanha_n"), chip("Conjunto nº", "conjunto_n"), chip("Anúncio nº", "anuncio_n")];
const DATA_EXTRA = [chip("Data (DD/MM)", "data"), chip("Ano", "ano"), chip("Ano (2)", "ano2"), chip("Mês", "mes"), chip("Dia", "dia")];
const fmts = (prefix: "data" | "hoje", list: readonly string[]) => list.map((f) => chip(f.replace(/AAAA/, "AAAA"), `${prefix}:${f}`));
const ALL_TOKENS = [...GROUPS.flatMap((g) => g.chips), chip("Sequencial", "n"), ...POSICAO, ...DATA_EXTRA, ...fmts("data", [...DATE_FORMATS_BR, ...DATE_FORMATS_US]), ...fmts("hoje", [...DATE_FORMATS_BR, ...DATE_FORMATS_US])].map((c) => c.token);

const TOKEN_SPLIT = /(\{\w+(?::[^{}]*)?\})/;
const bytes = (s: string) => new TextEncoder().encode(s).length;

function Group({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="h-px flex-1 bg-border" />
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-subtle-foreground">{title}</h3>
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
  const [tpl, setTpl] = useState(naming[level]);
  const [seqStart, setSeqStart] = useState(naming.seqStart ?? "1");
  const [custom, setCustom] = useState<Record<string, string>>(naming.custom ?? {});
  const [presets, setPresets] = useState(() => lk.presets.filter((p) => p.kind === "naming").map((p) => ({ id: p.id, name: p.name, data: p.data })));
  const [presetId, setPresetId] = useState("");
  const [saving, setSaving] = useState<{ name: string } | null>(null);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hojeOpen, setHojeOpen] = useState(false);
  const [newVar, setNewVar] = useState<{ name: string; value: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [ac, setAc] = useState<{ from: number; items: string[]; idx: number } | null>(null);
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
    const m = /\{\{?([\w:]*)$/.exec(v.slice(0, pos));
    const customTokens = Object.keys(custom).map((k) => `{x:${k}}`);
    const items = m ? [...ALL_TOKENS, ...customTokens].filter((t) => t.slice(1).startsWith(m[1])).slice(0, 8) : [];
    setAc(m && items.length ? { from: pos - m[0].length, items, idx: 0 } : null);
  }
  function pick(token: string) {
    const pos = ta.current?.selectionStart ?? tpl.length;
    if (ac) write(tpl.slice(0, ac.from) + token + tpl.slice(pos), ac.from + token.length);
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
    if (!newVar || !/^[a-z0-9_]{1,20}$/.test(newVar.name)) return;
    setCustom({ ...custom, [newVar.name]: newVar.value });
    setNewVar(null);
  };

  const chipEl = (c: Chip, example?: string) => (
    <button key={c.token} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c.token)} title={c.token}
      className={cn("inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[12px] font-medium transition-colors duration-150", TONE[toneOf(c.token)])}>
      {/^{(data|hoje):/.test(c.token) ? (
        <>
          <span className="font-mono text-[11px]">{(example ?? ex(c.token)) || "—"}</span>
          <span className="rounded bg-rose-500/25 px-1 font-mono text-[9px] text-rose-200">{c.label}</span>
        </>
      ) : (
        <>
          <span>{c.label}</span>
          <span className="max-w-[7rem] truncate font-mono text-[10px] opacity-60">{(example ?? ex(c.token)) || "—"}</span>
        </>
      )}
    </button>
  );
  return (
    <Modal
      open={open} onClose={onClose} className="max-w-5xl" finishLabel="Usar modelo" finishDisabled={!tpl.trim()}
      onFinish={() => { onUse(data()); onClose(); }}
      title={<span className="flex items-center gap-2">Nomenclatura <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">{LEVEL_LABEL[level]}</span></span>}
    >
      <div className="grid h-[62vh] gap-5 sm:grid-cols-[280px_1fr]">
        <aside aria-label="Variáveis" className="min-h-0 space-y-4 overflow-y-auto pr-1">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Variáveis</h3>
            <Button type="button" size="sm" variant="outline" onClick={() => { void copyText(tpl).then((ok) => { if (!ok) return; setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}><Copy /> {copied ? "Copiado" : "Copiar"}</Button>
          </div>
          {GROUPS.map((g) => <Group key={g.title} title={g.title}>{g.chips.map((c) => chipEl(c))}</Group>)}
          <Group title="Sequencial">
            {chipEl(chip("Sequencial", "n"))}
            {POSICAO.map((c) => chipEl(c))}
            <label className="flex w-full items-center gap-2 text-xs">Início
              <input aria-label="Início do sequencial" inputMode="numeric" className={`${field} w-20`} value={seqStart} onChange={(e) => setSeqStart(e.target.value.replace(/\D/g, "").slice(0, 9))} onBlur={() => !seqStart && setSeqStart("1")} />
              <span className="text-[11px] text-muted-foreground">&quot;01&quot; = 2 dígitos</span>
            </label>
          </Group>
          <Group title="Data programada">
            {DATA_EXTRA.map((c) => chipEl(c))}
            <p className="w-full text-[11px] text-muted-foreground">BR</p>
            {fmts("data", DATE_FORMATS_BR).map((c) => chipEl(c))}
            <p className="w-full text-[11px] text-muted-foreground">EUA</p>
            {fmts("data", DATE_FORMATS_US).map((c) => chipEl(c))}
          </Group>
          <div className="space-y-1.5">
            <button type="button" aria-expanded={hojeOpen} onClick={() => setHojeOpen(!hojeOpen)} className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {hojeOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />} Data atual
            </button>
            {hojeOpen && <div className="flex flex-wrap gap-1.5">{fmts("hoje", [...DATE_FORMATS_BR, ...DATE_FORMATS_US]).map((c) => chipEl(c))}</div>}
          </div>
          <Group title="Personalizadas" right={<Button type="button" size="xs" variant="outline" onClick={() => setNewVar({ name: "", value: "" })}><Plus /> Criar variável</Button>}>
            {Object.entries(custom).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1">
                {chipEl({ label: k, token: `{x:${k}}` }, v)}
                <button type="button" aria-label={`Remover ${k}`} className="text-muted-foreground hover:text-destructive" onClick={() => setCustom(Object.fromEntries(Object.entries(custom).filter(([n]) => n !== k)))}><X className="size-3.5" /></button>
              </span>
            ))}
            {!Object.keys(custom).length && !newVar && <p className="text-[11px] text-muted-foreground">Nenhuma variável criada.</p>}
            {newVar && (
              <div className="flex w-full flex-col gap-1.5 rounded-lg border border-white/10 p-2">
                <input aria-label="Nome da variável" placeholder="nome (a-z, 0-9, _)" maxLength={20} className={field} value={newVar.name} onChange={(e) => setNewVar({ ...newVar, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} />
                <input aria-label="Valor da variável" placeholder="valor" maxLength={100} className={field} value={newVar.value} onChange={(e) => setNewVar({ ...newVar, value: e.target.value })} onKeyDown={(e) => e.key === "Enter" && addVar()} />
                <div className="flex justify-end gap-1.5"><Button type="button" size="xs" variant="ghost" onClick={() => setNewVar(null)}>Cancelar</Button><Button type="button" size="xs" disabled={!newVar.name} onClick={addVar}>Adicionar</Button></div>
              </div>
            )}
          </Group>
        </aside>

        <section className="min-h-0 min-w-0 space-y-3 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Preset de nomenclatura" className={`${field} min-w-44 flex-1`} value={presetId} onChange={(e) => loadPreset(e.target.value)}>
              <option value="">Preset…</option>
              {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <Button type="button" variant="outline" onClick={() => { setSaveMsg(null); setSaving({ name: presets.find((p) => p.id === presetId)?.name ?? "" }); }}>Salvar</Button>
            <Button type="button" variant="ghost" onClick={() => { setTpl(""); setAc(null); ta.current?.focus(); }}>Limpar</Button>
          </div>
          {saving && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 p-2">
              <input aria-label="Nome do preset" placeholder="Nome do preset" maxLength={80} className={`${field} min-w-40 flex-1`} value={saving.name} onChange={(e) => setSaving({ name: e.target.value })} />
              <Button type="button" size="sm" disabled={busy || !saving.name.trim()} onClick={() => void save(false)}>Salvar como novo</Button>
              {presetId && <Button type="button" size="sm" variant="outline" disabled={busy || !saving.name.trim()} onClick={() => void save(true)}>Sobrescrever</Button>}
              <Button type="button" size="sm" variant="ghost" onClick={() => setSaving(null)}>Cancelar</Button>
            </div>
          )}
          {saveMsg && <p role={saveMsg.ok ? "status" : "alert"} className={cn("text-xs", saveMsg.ok ? "text-muted-foreground" : "text-destructive")}>{saveMsg.text}</p>}

          <div className="space-y-1">
            <label htmlFor="nom-modelo" className="text-xs font-medium">Modelo</label>
            <div className="relative rounded-lg border bg-background font-mono text-[14px] leading-5">
              {/* camada de destaque: define a altura; o texto real é o da textarea por cima */}
              <div aria-hidden className="pointer-events-none min-h-[88px] whitespace-pre-wrap break-words px-2 py-1.5 text-transparent">
                {tpl.split(TOKEN_SPLIT).map((p, i) => (i % 2 ? <mark key={i} className={cn("rounded text-transparent", MARK[toneOf(p)])}>{p}</mark> : p))}
                {"​\n"}
              </div>
              <textarea
                id="nom-modelo" ref={ta} data-autofocus value={tpl} onChange={onChange} onKeyDown={onKeyDown} onBlur={() => setTimeout(() => setAc(null), 150)} spellCheck={false}
                className="absolute inset-0 size-full resize-none overflow-hidden bg-transparent px-2 py-1.5 whitespace-pre-wrap break-words outline-none"
              />
              {ac && (
                <ul role="listbox" aria-label="Variáveis" className="absolute left-2 top-full z-10 mt-1 max-h-48 w-64 overflow-auto rounded-lg border border-white/10 bg-card p-1 shadow-xl">
                  {ac.items.map((t, i) => (
                    <li key={t} role="option" aria-selected={i === ac.idx} onMouseDown={(e) => { e.preventDefault(); pick(t); }} className={cn("flex cursor-pointer justify-between gap-2 rounded px-2 py-1 text-xs", i === ac.idx && "bg-primary/15")}>
                      <span className="font-mono">{t}</span><span className="max-w-24 truncate text-muted-foreground">{ex(t)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">Digite {"{"} para ver as variáveis</p>
          </div>

          <div className="space-y-1">
            <h3 className="text-xs font-medium">Pré-visualização</h3>
            <div className="min-h-10 break-all rounded-lg border border-white/10 bg-muted/20 px-3 py-2 font-mono text-[14px]">{out.name || <span className="text-muted-foreground">—</span>}</div>
            <p role="status" className={cn("text-xs tabular-nums", out.truncated ? "text-destructive" : chars > 200 ? "text-amber-500" : "text-muted-foreground")}>
              {out.truncated ? `Mais de ${MAX_NAME_BYTES} bytes: o nome será encurtado.` : `${chars} caracteres${bytes(out.name) !== chars ? ` (${bytes(out.name)} bytes)` : ""}`}
            </p>
          </div>
        </section>
      </div>
    </Modal>
  );
}
