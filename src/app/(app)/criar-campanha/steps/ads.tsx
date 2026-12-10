"use client";
import { Collapsible } from "@base-ui/react/collapsible";
import { Dialog } from "@base-ui/react/dialog";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Link2, Loader2, Shield, X } from "lucide-react";
import Link from "next/link";
import { IconLanguage, IconPlus } from "@/components/icons/tabler";
import { IconFlask } from "@/components/icons/tabler-media-create";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { META_LOCALES, type LanguageTranslation, type LanguagesConfig, type MetaLocaleCode } from "@/lib/bulk/languages";
import { LEAD_CTAS, usesSingleText } from "@/lib/bulk/schema";
import { leadForm, urlIssue } from "@/lib/bulk/wizard";
import { filterActivePoolPages, findBlacklistedDraftPages, type PoolDistributionMode } from "@/lib/page-pools";
import { PROTECTION_PARAM, urlMatchesAllowedDomains } from "@/lib/protection";
import { generateAiTexts, listForms } from "../actions";
import { SearchList } from "./search-list";
import { MAX_NAME_BYTES, renderName } from "@/lib/naming";
import { cn } from "@/lib/utils";
import type { Draft, ProtectionOpt, StepProps } from "../types";
import { NamingModal, previewVars } from "./naming";
import { saveTextPreset } from "./preset-actions";
import { Facebook, InstagramPicker, PagePicker, PoolPicker } from "./page-picker";
import { Checkbox } from "./audience-ui";
import { area, TemplateField, field, Field, GenerateButton, InfoTip, Switch } from "./ui";
import { Select } from "@/components/app/select";

// the reference's labels and order; a value outside the list (old draft, e.g. NO_BUTTON) still shows
const CTAS: Record<string, string> = {
  SUBSCRIBE: "Assinar", WATCH_MORE: "Assistir Mais", DOWNLOAD: "Baixar", SIGN_UP: "Cadastrar", APPLY_NOW: "Candidatar-se Agora",
  SHOP_NOW: "Comprar Agora", BUY_NOW: "Comprar Agora", MESSAGE_PAGE: "Enviar Mensagem", CONTACT_US: "Fale Conosco",
  WHATSAPP_MESSAGE: "Mensagem no WhatsApp", GET_OFFER: "Obter Oferta", ORDER_NOW: "Pedir Agora", BOOK_NOW: "Reservar Agora",
  LEARN_MORE: "Saiba Mais", GET_QUOTE: "Solicitar Orçamento", SEE_DETAILS: "Ver Detalhes",
};
const MAX_PRIMARY = 125; // above this the feed cuts the text, but Meta still accepts it
const MAX_HEADLINE = 255;
const MAX_OPTIONS = 5; // Meta accepts up to 5 texts per field in variations
const URL_VARS = ["{{campaign.name}}", "{{campaign.id}}", "{{adset.name}}", "{{adset.id}}", "{{ad.name}}", "{{ad.id}}", "{{placement}}", "{{site_source_name}}"];
// AdsForge variables in the URL parameters, in the reference's rows; lib/bulk/expand.ts replaces them at creation
const ADSFORGE_URL_VARS: [string, string[]][] = [
  ["Conta", ["conta_nome", "conta_apelido", "conta_id"]],
  ["Criativo", ["criativo", "criativos"]],
  ["Campanha", ["budget", "pixel", "estrutura", "objetivo", "pagina"]],
  ["Catálogo", ["catalogo_nome", "conjunto_de_produtos"]],
  ["Fila/Ordem", ["fila", "index", "conjunto", "adset", "sequencial:XX"]],
  ["Data/Hora", ["ano", "mes", "dia", "hora", "minuto"]],
];
const INFO = {
  primaryText: "O texto principal aparece acima da mídia do anúncio. O máximo recomendado é 125 caracteres: acima disso a Meta encurta a exibição com \"ver mais\".",
  title: "Aparece em destaque abaixo da mídia.",
  description: "Texto adicional (nem sempre visível).",
  params: "Parâmetros acrescentados à URL de destino para rastrear a campanha. Todo texto é enviado exatamente como você escreveu, exceto as variáveis de “Variáveis disponíveis”, que o Facebook e o AdsForge trocam por valores automáticos.",
  vars: "As variáveis do Facebook são resolvidas na entrega do anúncio; as do AdsForge, na criação da campanha. Atenção: adset (AdsForge) devolve o índice do conjunto, como 01, enquanto adset.name (Facebook) devolve o nome. Variáveis fora destas listas seguem intactas na URL.",
};
const card = "rounded-[14px] border border-border bg-card";
const textBox = cn(area, "block min-h-16 px-3 py-2 leading-5"); // 64px textarea, padding 8×12, line-height 20; block: no leftover line below
const varTag = "inline-flex max-w-full items-center break-all rounded-[4px] px-1.5 py-0.5 font-mono text-[11px] select-all"; // variable tag: clicking selects the text

// the reference's tabler icons (stroke 2) that lucide draws differently
const tabler = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const ICONS = {
  janela: ["M4 5a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1l0 -14", "M4 8h16", "M8 4v4", "M9.5 14.5l1.5 1.5l3 -3"],
  varinha: ["M6 21l15 -15l-3 -3l-15 15l3 3", "M15 6l3 3", "M9 3a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2", "M19 13a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2"],
  disquete: ["M6 4h10l4 4v10a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2", "M10 14a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", "M14 4l0 4l-6 0l0 -4"],
  lixeira: ["M4 7l16 0", "M10 11l0 6", "M14 11l0 6", "M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12", "M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3"],
  frasco: ["M9 3l6 0", "M10 9l4 0", "M10 3v6l-4 11a.7 .7 0 0 0 .5 1h11a.7 .7 0 0 0 .5 -1l-4 -11v-6"],
  brilho: ["M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6"],
  cerebro: ["M15.5 13a3.5 3.5 0 0 0 -3.5 3.5v1a3.5 3.5 0 0 0 7 0v-1.8", "M8.5 13a3.5 3.5 0 0 1 3.5 3.5v1a3.5 3.5 0 0 1 -7 0v-1.8", "M17.5 16a3.5 3.5 0 0 0 0 -7h-.5", "M19 9.3v-2.8a3.5 3.5 0 0 0 -7 0", "M6.5 16a3.5 3.5 0 0 1 0 -7h.5", "M5 9.3v-2.8a3.5 3.5 0 0 1 7 0v10"],
  ajustes: ["M4 10a2 2 0 1 0 4 0a2 2 0 0 0 -4 0", "M6 4v4", "M6 12v8", "M10 16a2 2 0 1 0 4 0a2 2 0 0 0 -4 0", "M12 4v10", "M12 18v2", "M16 7a2 2 0 1 0 4 0a2 2 0 0 0 -4 0", "M18 4v1", "M18 9v11"],
  sticker: ["M20 12l-2 .5a6 6 0 0 1 -6.5 -6.5l.5 -2l8 8", "M20 12a8 8 0 1 1 -8 -8"],
  texto: ["M4 20l3 0", "M14 20l7 0", "M6.9 15l6.9 0", "M10.2 6.3l5.8 13.7", "M5 20l6 -16l2 0l7 16"],
  etiqueta: ["M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3"],
  foto: ["M15 8h.01", "M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12", "M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5", "M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3"],
  video: ["M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4", "M3 8a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -8"],
  mensagem: ["M8 9h8", "M8 13h6", "M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12"],
  mundo: ["M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0", "M3.6 9h16.8", "M3.6 15h16.8", "M11.5 3a17 17 0 0 0 0 18", "M12.5 3a17 17 0 0 1 0 18"],
  ponteiro: ["M7.904 17.563a1.2 1.2 0 0 0 2.228 .308l2.09 -3.093l4.907 4.907a1.067 1.067 0 0 0 1.509 0l1.047 -1.047a1.067 1.067 0 0 0 0 -1.509l-4.907 -4.907l3.113 -2.09a1.2 1.2 0 0 0 -.309 -2.228l-13.582 -3.904l3.904 13.563"],
} as const;
type IconName = keyof typeof ICONS;
const Tb = ({ i, className }: { i: IconName; className?: string }) => <svg {...tabler} className={cn("shrink-0", className)}>{ICONS[i].map((d) => <path key={d} d={d} />)}</svg>;

// the reference's Advantage+ Creative without catalog: 6 in Preview Avançado and 3 essential, all off; `ai` = AI badge
// `soon`: no key verified on Meta (the worker doesn't send it): off with "Em breve", left out of "Todas as Otimizações" and the count
// (Product Tags and Video Effects have no key in the v27.0 Advantage+ Creative docs; video_filtering is something else; product_extensions, the catalog's product showcase, the worker always sends OPT_OUT)
type Feature = { k: string; l: string; i: IconName; ai?: boolean; soon?: boolean };
const ADVANCED: Feature[] = [
  { k: "stickerCta", l: "Sticker CTA", i: "sticker", ai: true }, { k: "textImprovements", l: "Melhorias de Texto", i: "texto", ai: true },
  { k: "productTags", l: "Tags de Produto", i: "etiqueta", soon: true }, { k: "imageTouchUps", l: "Retoques de Vídeo/Imagem", i: "foto", ai: true },
  { k: "videoEffects", l: "Efeitos de Vídeo", i: "video", soon: true }, { k: "dynamicDescription", l: "Descrição Dinâmica", i: "mensagem", ai: true },
];
const ESSENTIAL: Feature[] = [
  { k: "siteExtensions", l: "Extensões do Site", i: "mundo" }, { k: "relevantComments", l: "Comentários Relevantes", i: "mensagem" },
  { k: "enhanceCta", l: "Melhorar CTA", i: "ponteiro" },
];
// the Campaign step's "Em breve" badge
const soon = "inline-flex h-4 items-center rounded-full border border-transparent bg-muted px-1.5 text-[10px] font-medium text-muted-foreground";
type TextField = "primaryTexts" | "headlines" | "descriptions";
type Rows = Partial<Record<TextField, string[]>>;
type Texts = Pick<NonNullable<Draft["texts"]>, TextField>;

// the step unmounts when switching steps; like the reference, "Configurações Avançadas", "Variáveis disponíveis" and the Variations come back as they were
let advancedOpen = false;
let varsListOpen = true;
// Variations (switch, on-screen rows including empty ones and the text kept for each mode): only restored if the draft's texts are the same object
// as when leaving the step; another draft or preset starts over from what's saved
let variations: { texts: unknown; multi: boolean; rows: Rows; saved: { single?: Texts; variations?: Texts } } | null = null;

const CardTitle = ({ icon, className, children }: { icon?: React.ReactNode; className?: string; children: React.ReactNode }) => <h2 className={cn("flex items-center gap-2 text-[16px] font-semibold leading-6", className)}>{icon}{children}</h2>;

// label + (?) like the reference's LabelWithHelp (gap 4 + the (?)'s margin); `inline` = without the gap, as in URL Parameters
const LabelWithHelp = ({ children, info, inline }: { children: string; info: string; inline?: boolean }) => <span className={cn("flex min-w-0 items-center text-[14px] font-medium leading-none", !inline && "gap-1")}>{children}<InfoTip text={info} label={children.replace(/ \*$/, "")} /></span>;

// above the limit it turns amber, without blocking
const Counter = ({ n, max = MAX_PRIMARY }: { n: number; max?: number }) => <span className={cn("text-[10px] tabular-nums", n > max ? "font-medium text-warning" : "text-muted-foreground")}>{n}/{max}</span>;

// up to 5 options with an "n/5" index and a trash icon from 2 on; `rows` are the on-screen rows (including empty ones), the draft stores only the filled ones
function ListField({ label, rows: initialRows, onChange, max, input, placeholder }: { label: string; rows: string[]; onChange: (rows: string[]) => void; max?: number; input?: boolean; placeholder?: string }) {
  const [rows, setRows] = useState(initialRows);
  const push = (next: string[]) => { setRows(next); onChange(next); };
  return (
    <div className="space-y-2">
      <span className="block text-[14px] font-medium leading-none">{label}</span>
      {rows.map((r, i) => {
        const p = { "aria-label": `${label} ${i + 1}`, placeholder, value: r, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => push(rows.map((x, j) => (j === i ? e.target.value : x))) };
        return (
          <div key={i} className="flex items-start gap-2">
            <span className="w-8 shrink-0 pt-2 text-xs text-muted-foreground">{i + 1}/{MAX_OPTIONS}</span>
            <div className="min-w-0 flex-1 space-y-1">
              {input ? <input {...p} className={cn(field, "w-full")} /> : <textarea rows={2} {...p} className={textBox} />}
              {max && <p className="flex justify-end"><Counter n={r.length} max={max} /></p>}
            </div>
            {rows.length > 1 && <Button type="button" size="icon" variant="ghost" className="mt-0.5 hover:bg-accent/50" aria-label={`Remover ${label} ${i + 1}`} onClick={() => push(rows.filter((_, j) => j !== i))}><Tb i="lixeira" className="size-4" /></Button>}
          </div>
        );
      })}
      {rows.length < MAX_OPTIONS && <Button type="button" variant="outline" className="h-8 gap-1.5 px-2.5" onClick={() => push([...rows, ""])}><IconPlus className="mr-1 size-3" /> Adicionar opção</Button>}
    </div>
  );
}

// `attempted`: the user clicked "Criar Campanha" with something pending; the required fields start showing the error
export function Ads({ cfg, set, lk, attempted }: StepProps & { attempted?: boolean }) {
  const t = cfg.texts ?? { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" };
  const setT = (p: Partial<typeof t>) => set({ texts: { ...t, ...p } });
  const [version, setVersion] = useState(0); // remounts the lists when a preset replaces them
  const restored = cfg.texts && variations?.texts === cfg.texts ? variations : null;
  const [multi, setMulti] = useState(() => restored?.multi ?? (t.primaryTexts.length > 1 || t.headlines.length > 1 || t.descriptions.length > 1));
  const [advOpen, setAdvOpenState] = useState(advancedOpen);
  const setAdvOpen = (v: boolean) => { advancedOpen = v; setAdvOpenState(v); };
  const [varsOpen, setVarsOpenState] = useState(varsListOpen);
  const setVarsOpen = (v: boolean) => { varsListOpen = v; setVarsOpenState(v); };
  const [urlTouched, setUrlTouched] = useState(false);
  const [namer, setNamer] = useState({ id: 0, open: false });
  const [pageMode, setPageMode] = useState<Record<string, "page" | "pool">>({});
  // variation rows as on screen (including empty ones): they come back unchanged when switching off and on
  const [textRows, setTextRows] = useState<Rows>(restored?.rows ?? {});
  const listProps = (k: TextField) => ({ rows: textRows[k] ?? (t[k].length ? t[k] : [""]), onChange: (rows: string[]) => { setTextRows((l) => ({ ...l, [k]: rows })); setT({ [k]: rows.filter((s) => s.trim()) }); } });
  const accounts = cfg.accounts ?? [];
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  // final name size ("~" with variables: changes per account and creative); empty doesn't show
  const adName = naming.ad ? renderName(naming.ad, previewVars(cfg, lk, "ad", naming.seqStart ?? "1", naming.custom ?? {})).name : "";
  const one = (v: string) => (v.trim() ? [v] : []);
  // like the reference, the single and variations modes keep separate texts; only the visible one goes into the draft
  const saved = useRef<{ single?: Texts; variations?: Texts }>(restored?.saved ?? {});
  useEffect(() => { variations = { texts: cfg.texts, multi, rows: textRows, saved: saved.current }; });
  const toggleMulti = (on: boolean) => {
    setMulti(on);
    const current = { primaryTexts: t.primaryTexts, headlines: t.headlines, descriptions: t.descriptions };
    saved.current[on ? "single" : "variations"] = current;
    // 1st time in variations: starts with the single mode's text
    setT(saved.current[on ? "variations" : "single"] ?? (on ? current : { primaryTexts: [], headlines: [], descriptions: [] }));
    setVersion(version + 1);
  };
  const tags = cfg.urlTags ?? "";
  const setTags = (v: string) => set({ urlTags: v.replace(/[\r\n]+/g, "") || undefined });

  const textPresets = lk.presets.filter((p) => p.kind === "text");
  // URL error after trying to create; before that, only when leaving the field with something typed (empty isn't flagged, like the reference)
  const form = leadForm(cfg);
  const app = cfg.objective === "OUTCOME_APP_PROMOTION";
  // form and app don't use the destination URL (the ad opens the form / the store)
  const noUrl = form || app;
  const urlError = noUrl ? null : attempted ? urlIssue(t.url) : urlTouched && t.url.trim() ? urlIssue(t.url) : null;
  const ctas = form ? Object.entries(CTAS).filter(([v]) => (LEAD_CTAS as readonly string[]).includes(v)) : Object.entries(CTAS);
  const urlInvalid = !!urlError;

  // "Gerar com IA": variations from the texts, the link and the page; the user's texts stay first, up to 5 per field
  const [ai, setAi] = useState<{ busy: boolean; error?: string }>({ busy: false });
  async function generateWithAi() {
    setAi({ busy: true });
    const pageName = lk.pages.find((p) => p.fbPageId === accounts.find((a) => a.pageId)?.pageId)?.name;
    const r = await generateAiTexts({ primaryTexts: t.primaryTexts, headlines: t.headlines, descriptions: t.descriptions, url: noUrl ? "" : t.url, pageName });
    if (!r.ok) return setAi({ busy: false, error: r.error });
    setAi({ busy: false });
    const merge = (k: TextField) => [...new Set([...t[k], ...r.texts[k]])].slice(0, MAX_OPTIONS);
    if (!multi) saved.current.single = { primaryTexts: t.primaryTexts, headlines: t.headlines, descriptions: t.descriptions };
    setMulti(true);
    setT({ primaryTexts: merge("primaryTexts"), headlines: merge("headlines"), descriptions: merge("descriptions") });
    setTextRows({});
    setVersion(version + 1);
    toast.success("Variações geradas com IA. Revise antes de criar a campanha.");
  }

  return (
    <div className="space-y-3">
        {/* 42px header (10px on top, title 24, 8 below) and 8px 16px 16px body, like the reference; the column takes the full width */}
        <section className={card}>
          <div className="px-4 pb-2 pt-2.5">
            <CardTitle icon={<Facebook className="size-4 text-[oklch(0.546_0.245_262.881)]" />}>Páginas e Distribuição</CardTitle>
          </div>
          <div className="space-y-2 px-4 pb-4 pt-2">
            {(() => {
              const conns = new Map(lk.accounts.map((x) => [x.id, x.connectionId]));
              const hits = findBlacklistedDraftPages(accounts, lk.blacklistedPages, conns);
              if (!hits.length) return null;
              return (
                <div role="alert" className="flex items-start gap-2 rounded-[8px] border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <span>
                    {hits.length === 1
                      ? `A página "${hits[0].name}" deste rascunho está na Blacklist e não pode ser usada.`
                      : `${hits.length} páginas deste rascunho estão na Blacklist (${hits.map((h) => h.name).join(", ")}) e precisam ser substituídas.`}
                  </span>
                </div>
              );
            })()}
            {accounts.length > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-medium">Páginas por Conta *</span>
                <span className="text-xs text-muted-foreground">
                  {accounts.filter((a) => {
                    const info = lk.accounts.find((x) => x.id === a.adAccountId);
                    if (a.pagePoolId) {
                      const pl = lk.pagePools.find((x) => x.id === a.pagePoolId);
                      return !!pl && filterActivePoolPages(pl.items, { connectionId: info?.connectionId, requireCanAdvertise: true }).length > 0;
                    }
                    const bl = a.pageId && lk.blacklistedPages.some((p) => p.fbPageId === a.pageId && (!info?.connectionId || p.connectionId === info.connectionId));
                    return !!a.pageId && !bl;
                  }).length}/{accounts.length} configurados
                </span>
              </div>
            )}
            {accounts.length === 0 && <p className="text-[14px] text-muted-foreground">Nenhuma conta selecionada.</p>}
            <ul className="space-y-2">
              {accounts.map((a) => {
                const info = lk.accounts.find((x) => x.id === a.adAccountId);
                const pages = lk.pages.filter((p) => p.connectionId === info?.connectionId);
                const mode = pageMode[a.adAccountId] ?? (a.pagePoolId ? "pool" : "page");
                const blacklistedMatch = a.pageId
                  ? lk.blacklistedPages.find((p) => p.fbPageId === a.pageId && (!info?.connectionId || p.connectionId === info.connectionId))
                  : undefined;
                const selectedPool = a.pagePoolId ? lk.pagePools.find((pl) => pl.id === a.pagePoolId) : undefined;
                const activePoolPages = selectedPool
                  ? filterActivePoolPages(selectedPool.items, { connectionId: info?.connectionId, requireCanAdvertise: true })
                  : [];
                const poolInvalid = mode === "pool" && (!a.pagePoolId || !selectedPool || activePoolPages.length === 0 || form);
                const complete = mode === "pool" ? !poolInvalid : (!!a.pageId && !blacklistedMatch);
                const missingPage = !!attempted && !complete;
                return (
                  <li key={a.adAccountId} className={cn("flex flex-col gap-2 rounded-[8px] border px-3 py-2.5", complete ? "border-success/30 bg-success/5" : "border-border")}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="block truncate text-[14px] font-medium">{info?.name ?? a.adAccountId}</span>
                        <span className="block text-[10px] text-muted-foreground">ID {info?.fbId?.replace(/^act_/, "") ?? a.adAccountId}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="inline-flex rounded-[8px] border border-border bg-background/60 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setPageMode((m) => ({ ...m, [a.adAccountId]: "page" }));
                              if (a.pagePoolId) patchAcc(a.adAccountId, { pagePoolId: undefined, pageDistribution: undefined });
                            }}
                            className={cn("rounded-[6px] px-2 py-1 font-medium transition-colors", mode === "page" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                          >
                            Página única
                          </button>
                          <button
                            type="button"
                            disabled={form || !lk.pagePools.length}
                            title={form ? "Formulário instantâneo exige página única" : !lk.pagePools.length ? "Crie pools em Páginas para usar aqui" : undefined}
                            onClick={() => {
                              setPageMode((m) => ({ ...m, [a.adAccountId]: "pool" }));
                              patchAcc(a.adAccountId, { pageId: "", pageDistribution: a.pageDistribution ?? "ad", instagramId: undefined, instagramIds: undefined, leadFormId: undefined });
                            }}
                            className={cn("rounded-[6px] px-2 py-1 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50", mode === "pool" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                          >
                            Pool de Páginas
                          </button>
                        </div>
                        {complete && <span className="shrink-0 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">Completo</span>}
                      </div>
                    </div>

                    {mode === "page" ? (
                      <>
                        <div className="space-y-1">
                          {/* without an Instagram choice Meta already uses the page's: choosing the page doesn't touch it */}
                          {/* the form belongs to the page: switching the page clears the chosen one */}
                          <PagePicker
                            pages={pages}
                            value={a.pageId ?? ""}
                            invalid={missingPage || !!blacklistedMatch}
                            blacklistedName={blacklistedMatch?.name}
                            onPick={(p) => patchAcc(a.adAccountId, { pageId: p.fbPageId, pagePoolId: undefined, pageDistribution: undefined, ...(p.fbPageId !== a.pageId ? { leadFormId: undefined } : {}) })}
                          />
                          {blacklistedMatch && (
                            <p className="text-xs text-warning">
                              A página &ldquo;{blacklistedMatch.name}&rdquo; está na Blacklist. Escolha outra página ou um Pool.
                            </p>
                          )}
                          {missingPage && !blacklistedMatch && <p className="text-xs text-destructive">Selecione uma página do Facebook</p>}
                        </div>
                        {form && <LeadFormPicker accountId={a.adAccountId} pageId={a.pageId ?? ""} value={a.leadFormId} invalid={!!attempted && !a.leadFormId} onChange={(leadFormId) => patchAcc(a.adAccountId, { leadFormId })} />}
                        <div className="space-y-1.5">
                          <span className="flex items-center gap-1.5 text-xs font-medium">
                            Perfis do Instagram<span className="text-[10px] font-normal text-muted-foreground">Opcional</span>
                            <InfoTip text="Opcional. Sem seleção, a Meta usa o perfil do Instagram conectado à página do anúncio. Com mais de um perfil, os anúncios alternam entre eles." label="Perfis do Instagram" />
                            <span className="inline-flex h-3.5 items-center gap-1 rounded-full bg-success/20 px-1.5 text-[9px] font-bold tracking-wider text-success"><Tb i="frasco" className="mr-0.5 size-3" />BETA</span>
                          </span>
                          <InstagramPicker pages={pages} value={a.instagramIds ?? (a.instagramId ? [a.instagramId] : [])} onChange={(ids) => patchAcc(a.adAccountId, { instagramIds: ids.length ? ids : undefined, instagramId: undefined })} />
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2">
                        <PoolPicker
                          pools={lk.pagePools}
                          connectionId={info?.connectionId}
                          value={a.pagePoolId ?? ""}
                          invalid={missingPage}
                          onPick={(pagePoolId) => patchAcc(a.adAccountId, { pageId: "", pagePoolId, pageDistribution: a.pageDistribution ?? "ad", instagramId: undefined, instagramIds: undefined, leadFormId: undefined })}
                        />
                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                          <Select
                            aria-label={`Distribuição do pool ${info?.name ?? a.adAccountId}`}
                            className={`${field} h-8 text-xs`}
                            value={a.pageDistribution ?? "ad"}
                            onChange={(e) => patchAcc(a.adAccountId, { pageDistribution: e.target.value as PoolDistributionMode })}
                          >
                            <option value="ad">Rodízio por anúncio (alterna a cada anúncio)</option>
                            <option value="adset">Rodízio por conjunto (1 página por conjunto)</option>
                          </Select>
                          {selectedPool && (
                            <span className="text-xs text-muted-foreground">
                              {activePoolPages.length} {activePoolPages.length === 1 ? "página ativa" : "páginas ativas"} no rodízio
                            </span>
                          )}
                        </div>
                        {a.pagePoolId && selectedPool && activePoolPages.length === 0 && (
                          <p className="text-xs text-destructive">
                            Este pool não possui páginas ativas (fora da blacklist e aptas) nesta conexão.
                          </p>
                        )}
                        {a.pagePoolId && !selectedPool && (
                          <p className="text-xs text-destructive">O pool selecionado neste rascunho não existe mais.</p>
                        )}
                        {missingPage && !a.pagePoolId && (
                          <p className="text-xs text-destructive">Selecione um Pool de Páginas</p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* 52px header with the title at the top (10px) and 0 24px 14px body; counter above the field (only with text) and "Gerar" outside the field, 8px to the right */}
        <section className={card}>
          <div className="flex min-h-[52px] items-start px-4 py-2.5"><CardTitle icon={<Tb i="janela" className="size-4 text-foreground" />}>Nome do Anúncio<InfoTip text="Se vazio, usará o nome do arquivo criativo" label="Nome do Anúncio" /></CardTitle></div>
          <div className="space-y-2 px-6 pb-3.5">
            <div className="flex items-center justify-end">{naming.ad && <span className="text-[10px] tabular-nums text-muted-foreground">{/* "~" like the reference: only with a replaced variable or a typed "{{"; a loose "{x}" counts exactly */}
              {naming.ad.includes("{{") || adName !== naming.ad ? "~" : ""}{adName.length}/{MAX_NAME_BYTES}</span>}</div>
            <div className="flex items-center gap-2">
              {/* the reference's editor: ui-monospace 13px, placeholder in Geist Mono 14/20, no shadow or transition; focus is a 2px ring with offset */}
              <TemplateField aria-label="Nome do anúncio" placeholder="Digite aqui" className="flex-1" value={naming.ad} onChange={(ad) => set({ naming: { ...naming, ad } })} />
              <GenerateButton onClick={() => setNamer((n) => ({ id: n.id + 1, open: true }))}><Tb i="varinha" className="mr-0.5" /> Gerar</GenerateButton>
            </div>
          </div>
          <NamingModal key={namer.id} open={namer.open} level="ad" cfg={cfg} lk={lk} onClose={() => setNamer((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
        </section>

        {/* like the reference: 24px header, then two blocks (texts | URL and CTA) with 16px inside, 24px and a line between them */}
        <section className={cn(card, "flex flex-col gap-6 py-6")}>
          <div className="h-6 px-6"><CardTitle className="leading-4" icon={<Tb i="janela" className="size-4 text-foreground" />}>Conteúdo do Anúncio</CardTitle></div>
          <div className="space-y-6 px-6">
          <div className="space-y-4">
          <div className="flex items-center justify-end gap-3">
            <label className="flex select-none items-center gap-2 text-xs text-muted-foreground"><Switch on={multi} onChange={toggleMulti} label="Variações de texto" />Variações de texto</label>
            {/* "Gerar com IA": calls Anthropic on the server (lib/ai.ts) */}
            <span className="relative inline-flex">
              <span aria-hidden className="absolute -inset-0.5 animate-pulse rounded-md bg-gradient-to-r from-violet-500 to-fuchsia-500 opacity-60 blur-sm" />
              <Button type="button" variant="outline" disabled={ai.busy} onClick={generateWithAi} className="relative h-8">{ai.busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Tb i="brilho" className="mr-2 size-4" />}Gerar com IA</Button>
            </span>
            <SaveTextButton texts={t} />
            {/* AdsForge extra: only shows when there's a saved text preset */}
            {textPresets.length > 0 && (
              <Select aria-label="Preset de textos" className={`${field} h-8 w-[150px] text-xs`} value="" onChange={(e) => { const p = textPresets.find((x) => x.id === e.target.value); if (p) { const d = p.data as Draft["texts"]; set({ texts: d }); setMulti(!!d && (d.primaryTexts.length > 1 || d.headlines.length > 1 || d.descriptions.length > 1)); setTextRows({}); setVersion(version + 1); } }}>
                <option value="" className="text-muted-foreground">Preset de textos</option>
                {textPresets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
          </div>
          {ai.error && <p role="alert" className="text-right text-xs text-destructive">{ai.error}</p>}
          {multi ? (
            <>
              <p className="flex items-center text-xs text-muted-foreground">Forneça até 5 opções por campo.<InfoTip text="A Meta testa as combinações e otimiza qual performa melhor. Os campos são independentes: pode ter 5 textos principais, 4 títulos e 3 descrições." label="Conteúdo do Anúncio" /></p>
              <ListField key={`p${version}`} label="Texto Principal" max={MAX_PRIMARY} placeholder="Escreva o texto principal do seu anúncio..." {...listProps("primaryTexts")} />
              <div className="grid gap-4 sm:grid-cols-2">
                <ListField key={`h${version}`} label="Título" input max={MAX_HEADLINE} placeholder="Digite aqui" {...listProps("headlines")} />
                <ListField key={`d${version}`} label="Descrição" input placeholder="Escreva uma descrição..." {...listProps("descriptions")} />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <span className="flex items-center justify-between"><LabelWithHelp info={INFO.primaryText}>Texto Principal</LabelWithHelp><Counter n={(t.primaryTexts[0] ?? "").length} /></span>
                <textarea rows={2} aria-label="Texto principal" placeholder="Escreva o texto principal do seu anúncio..." className={textBox} value={t.primaryTexts[0] ?? ""} onChange={(e) => setT({ primaryTexts: one(e.target.value) })} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><LabelWithHelp info={INFO.title}>Título</LabelWithHelp><input aria-label="Título" placeholder="Digite aqui" className={`${field} w-full`} value={t.headlines[0] ?? ""} onChange={(e) => setT({ headlines: one(e.target.value) })} /></div>
                <div className="space-y-2"><LabelWithHelp info={INFO.description}>Descrição</LabelWithHelp><input aria-label="Descrição" placeholder="Escreva uma descrição..." className={`${field} w-full`} value={t.descriptions[0] ?? ""} onChange={(e) => setT({ descriptions: one(e.target.value) })} /></div>
              </div>
            </>
          )}
          </div>
          <div role="none" className="h-px bg-border" />
          {/* 68px columns; with an error the URL loses its pb-2 (84px). The Select leaves a hidden input at the end, which already gives the CTA its bottom margin */}
          <div className="grid gap-4 md:grid-cols-2">
            {noUrl ? (
              <p className="pb-2 text-xs text-muted-foreground md:col-span-2">{form ? "O anúncio abre o formulário instantâneo escolhido para cada página; não há URL de destino." : "O anúncio leva à loja do app informada no passo Campanha, com o botão Instalar."}</p>
            ) : (
            <div className={cn("space-y-2 md:col-span-2", !urlError && "pb-2")}>
              <LabelWithHelp inline info="Link de destino do anúncio.">URL de Destino *</LabelWithHelp>
              <input type="url" aria-label="URL de destino" aria-invalid={urlInvalid || undefined} aria-describedby={urlInvalid ? "url-destino-erro" : undefined} className={cn(field, "w-full", urlInvalid && "border-destructive")} value={t.url} onChange={(e) => setT({ url: e.target.value })} onBlur={() => setUrlTouched(true)} placeholder="https://yoursite.com/offer" />
              {urlError && <p id="url-destino-erro" className="text-xs text-destructive">{urlError}</p>}
            </div>
            )}
            <div className="space-y-2 pb-2"><LabelWithHelp inline info="Texto que aparece no lugar da URL completa.">Link de exibição</LabelWithHelp><input aria-label="Link de exibição" className={`${field} w-full`} value={t.displayLink ?? ""} onChange={(e) => setT({ displayLink: e.target.value || undefined })} placeholder="seu-site.com" /></div>
            {!app && <div className="space-y-2"><LabelWithHelp inline info={form ? "Texto do botão do anúncio. O formulário instantâneo aceita só alguns botões." : "Texto do botão do anúncio."}>Botão de Ação (CTA)</LabelWithHelp>
              <Select aria-label="Botão de Ação (CTA)" aria-invalid={(form && !ctas.some(([v]) => v === t.cta)) || undefined} className={field} value={t.cta} onChange={(e) => setT({ cta: e.target.value })}>
                {!ctas.some(([v]) => v === t.cta) && <option value={t.cta}>{CTAS[t.cta] ?? t.cta}{form ? " (não aceito no formulário)" : ""}</option>}
                {ctas.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </div>}
          </div>
          <div role="none" className="h-px bg-border" />
          <LanguagesBlock
            value={cfg.languages}
            single={usesSingleText(cfg)}
            hasDefault={t.primaryTexts.length > 0 && t.headlines.length > 0}
            attempted={!!attempted}
            onChange={(languages) => set({ languages })}
          />
          </div>
        </section>

        {!noUrl && (
          <ProtectionCard
            protections={lk.protections}
            value={cfg.protection}
            destinationUrl={t.url}
            onChange={(protection) => set({ protection })}
          />
        )}

        {/* the whole header (52px, title at the top) opens and closes; the white arrow rotates in 150 ms and the content enters without animation */}
        <section className={card}>
          <h2 className="text-[16px] font-semibold leading-6">
            <button type="button" aria-expanded={advOpen} onClick={() => setAdvOpen(!advOpen)} className="flex min-h-[52px] w-full cursor-pointer items-start justify-between gap-2 rounded-[14px] px-4 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40">
              Configurações Avançadas
              <ChevronDown className={cn("mt-1 size-4 shrink-0 text-foreground transition-transform duration-150", advOpen && "rotate-180")} />
            </button>
          </h2>
          {advOpen && (
            <div className="space-y-4 px-4 pb-4">
              <div className="space-y-2">
                <LabelWithHelp inline info={INFO.params}>Parâmetros de URL</LabelWithHelp>
                <textarea rows={2} aria-label="Parâmetros de URL" className={cn(textBox, "font-mono")} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="utm_source=FB&utm_campaign={{campaign.id}}" />
                {/* opens and closes with fade + 8px from the top in 150 ms, like the reference's Collapsible */}
                <Collapsible.Root open={varsOpen} onOpenChange={setVarsOpen}>
                  <div className="flex min-w-0 items-center">
                    <Collapsible.Trigger className="flex items-center gap-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
                      <ChevronRight className={cn("size-3.5 transition-transform duration-200", varsOpen && "rotate-90")} />Variáveis disponíveis
                    </Collapsible.Trigger>
                    <InfoTip text={INFO.vars} label="Variáveis disponíveis" />
                  </div>
                  <Collapsible.Panel className="overflow-hidden data-[closed]:animate-out data-[closed]:fade-out-0 data-[closed]:slide-out-to-top-2 data-[open]:animate-in data-[open]:fade-in-0 data-[open]:slide-in-from-top-2">
                    <div role="group" aria-label="Variáveis disponíveis" className="space-y-3 pt-2">
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-muted-foreground">Facebook</p>
                        <div className="flex flex-wrap gap-1">{URL_VARS.map((v) => <span key={v} className={cn(varTag, "bg-muted text-muted-foreground")}>{v}</span>)}</div>
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs font-medium text-blue-600 dark:text-blue-400">AdsForge</p>
                        <div className="space-y-1.5">
                          {ADSFORGE_URL_VARS.map(([groupLabel, vs]) => (
                            <div key={groupLabel} className="flex flex-wrap items-center gap-1">
                              <span className="mr-1 min-w-[60px] text-[10px] font-medium uppercase tracking-wider text-muted-foreground/60">{groupLabel}</span>
                              {vs.map((v) => <span key={v} className={cn(varTag, "bg-blue-500/10 text-blue-600 dark:text-blue-400")}>{`{{${v}}}`}</span>)}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </Collapsible.Panel>
                </Collapsible.Root>
              </div>
              <div role="none" className="h-px bg-border" />
              <AdvantageCreative value={cfg.creativeFeatures ?? {}} onChange={(v) => set({ creativeFeatures: Object.values(v).some(Boolean) ? v : undefined })} />
              <div role="none" className="h-px bg-border" />
              {/* without the field Meta may enroll the ad; the reference sends it off */}
              <div className="flex items-center justify-between rounded-[10px] border border-border bg-muted/30 p-3">
                <label className="flex cursor-pointer items-center gap-3">
                  <Checkbox checked={!!cfg.multiAdvertiser} onChange={(v) => set({ multiAdvertiser: v || undefined })} />
                  <span className="flex min-h-5 min-w-0 items-center gap-1 text-sm font-medium leading-none">Multi-Advertiser Ads<InfoTip text="O anúncio pode ser exibido junto com anúncios de outros anunciantes, nos posicionamentos em que a Meta agrupa vários. Não é recomendado para a maioria das operações." label="Multi-Advertiser Ads" /></span>
                </label>
                <span className="shrink-0 rounded-full border border-warning/30 bg-background px-2 text-[9px] font-medium text-warning">Não recomendado</span>
              </div>
              {/* AdsForge extra the reference doesn't have: only shows to view or clear an already saved per-account URL */}
              {accounts.some((a) => a.url) && (
                <details className="text-[14px]">
                  <summary className="flex cursor-pointer items-center gap-1.5 text-muted-foreground"><Link2 className="size-3.5" /> URL por conta (opcional)</summary>
                  <ul className="mt-2 space-y-2">
                    {accounts.map((a) => (
                      <li key={a.adAccountId}>
                        <Field label={lk.accounts.find((x) => x.id === a.adAccountId)?.name ?? a.adAccountId} hint="Vazio = usa a URL de destino acima">
                          <input type="url" placeholder="Usar a URL padrão" className={`${field} w-full`} value={a.url ?? ""} onChange={(e) => patchAcc(a.adAccountId, { url: e.target.value })} />
                        </Field>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </section>
    </div>
  );
}

// active instant forms of the account's page, read from Meta on the server (the token doesn't reach the browser)
function LeadFormPicker({ accountId, pageId, value, invalid, onChange }: { accountId: string; pageId: string; value?: string; invalid?: boolean; onChange: (id: string | undefined) => void }) {
  const [res, setRes] = useState<{ pageId: string; forms?: { id: string; name: string }[]; error?: string } | null>(null);
  useEffect(() => {
    if (!pageId) return;
    let alive = true;
    void listForms(accountId, pageId).then((r) => { if (alive) setRes(r.ok ? { pageId, forms: r.forms } : { pageId, error: r.error }); });
    return () => { alive = false; };
  }, [accountId, pageId]);
  const current = res?.pageId === pageId ? res : null; // a response for another page doesn't count
  return (
    <div className="space-y-1.5">
      <span className="flex items-center gap-1.5 text-xs font-medium">Formulário instantâneo *<InfoTip text="Formulários ativos da página escolhida. Crie ou edite formulários no Gerenciador de Anúncios ou na Central de Formulários da página." label="Formulário instantâneo" /></span>
      <SearchList label="Formulário instantâneo" value={value ?? ""} onChange={(v) => onChange(v || undefined)} searchPlaceholder="Pesquisar por nome ou ID..." emptyText={pageId ? "Nenhum formulário ativo nesta página" : "Selecione a página antes"}
        placeholder={!pageId ? "Selecione a página antes" : current?.forms ? "Selecione o formulário" : current?.error ? "Não foi possível carregar" : "Carregando formulários…"}
        groups={[{ items: (pageId ? current?.forms ?? [] : []).map((f) => ({ value: f.id, label: f.name, sub: f.id })) }]} />
      {current?.error && <p role="alert" className="text-xs text-destructive">{current.error}</p>}
      {invalid && <p className="text-xs text-destructive">Selecione o formulário instantâneo</p>}
    </div>
  );
}

// Advantage+ Creative: the master switch turns on or off the ones that aren't "Em breve"; groups open without animation (Melhorias Essenciais already open)
function AdvantageCreative({ value, onChange }: { value: Record<string, boolean>; onChange: (v: Record<string, boolean>) => void }) {
  const [openGroups, setOpenGroups] = useState(["essencial"]);
  const all = [...ADVANCED, ...ESSENTIAL].filter((r) => !r.soon);
  const group = (id: string, title: string, icon: IconName, items: Feature[]) => {
    const open = openGroups.includes(id);
    const available = items.filter((r) => !r.soon);
    return (
      <div>
        <button type="button" aria-expanded={open} onClick={() => setOpenGroups(open ? openGroups.filter((x) => x !== id) : [...openGroups, id])} className="flex w-full cursor-pointer items-center justify-between rounded-[10px] border border-border p-2.5 transition-colors hover:bg-muted/50">
          <span className="flex items-center gap-2">
            <Tb i={icon} className="size-4 text-muted-foreground" />
            <span className="text-sm font-medium">{title}</span>
            <span className="rounded-full border border-border bg-background px-2 text-[9px] font-medium">{available.filter((r) => value[r.k]).length}/{available.length}</span>
          </span>
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        {open && (
          <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2 sm:pl-2">
            {items.map((r) => {
              const on = !r.soon && !!value[r.k]; // an old draft with the key on shows it off: the worker doesn't send it
              return (
                <div key={r.k} className={cn("flex items-center justify-between rounded-[10px] border p-2 transition-colors", r.soon ? "cursor-not-allowed border-border bg-muted/30" : on ? "border-primary/30 bg-primary/5" : "border-border hover:border-muted-foreground/30")}>
                  {/* the disabled switch is already at 50%: the dimming goes only on the label, without stacking */}
                  <span className={cn("flex items-center gap-2", r.soon && "opacity-50")}>
                    <Tb i={r.i} className={cn("size-3.5", on ? "text-primary" : "text-muted-foreground")} />
                    <span className="flex items-center gap-1">
                      <span className="text-[11px] font-medium leading-none">{r.l}</span>
                      {r.ai && <span className="inline-flex h-3.5 items-center rounded-full border border-border bg-background px-0.5" title="IA"><Tb i="brilho" className="size-3" /></span>}
                      {r.soon && <span className={soon}>Em breve</span>}
                    </span>
                  </span>
                  <Switch on={on} disabled={r.soon} onChange={(v) => onChange({ ...value, [r.k]: v })} label={r.l} className="scale-90" />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Tb i="brilho" className="size-4" />
        <div className="flex min-w-0 items-center"><h4 className="text-sm font-semibold">Advantage+ Creative</h4><InfoTip text="Configurações de aprimoramentos automáticos de criativos para seus anúncios" label="Advantage+ Creative" /></div>
      </div>
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-[10px] border border-border bg-linear-to-r from-primary/5 to-primary/10 p-2.5">
          <span className="flex items-center gap-2">
            <Tb i="cerebro" className="size-4 text-primary" />
            <span className="flex items-center gap-1 text-xs font-medium">Todas as Otimizações<InfoTip text="Ativa todas as melhorias automáticas de IA" label="Todas as Otimizações" /></span>
          </span>
          <Switch on={all.every((r) => value[r.k])} onChange={(v) => onChange(Object.fromEntries(all.map((r) => [r.k, v])))} label="Todas as Otimizações" />
        </div>
        {group("avancado", "Preview Avançado", "ajustes", ADVANCED)}
        {group("essencial", "Melhorias Essenciais", "brilho", ESSENTIAL)}
      </div>
    </div>
  );
}

// "Salvar texto" (floppy): saves the current texts as a text preset to reuse in other campaigns
function SaveTextButton({ texts }: { texts: NonNullable<Draft["texts"]> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const empty = !(texts.primaryTexts.length || texts.headlines.length || texts.descriptions.length);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    const r = await saveTextPreset({ name, data: texts });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    setName("");
    toast.success("Texto salvo");
  }
  return (
    <>
      <Button type="button" variant="outline" size="icon" aria-label="Salvar texto" title={empty ? "Preencha ao menos um campo de texto para salvar" : "Salvar texto"} disabled={empty} onClick={() => { setError(null); setOpen(true); }}><Tb i="disquete" className="size-4" /></Button>
      <Dialog.Root open={open} onOpenChange={(o) => { if (!busy) setOpen(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          {/* 50vw: Base UI reserves the scrollbar (scrollbar-gutter) and left-1/2 would end up 7.5px left of the reference's center; closing doesn't return focus to the floppy */}
          <Dialog.Popup initialFocus={inputRef} className="fixed left-[50vw] top-1/2 z-50 w-[calc(100%-2rem)] max-w-[512px] -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <form onSubmit={save} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Dialog.Title className="text-lg font-semibold leading-none">Salvar texto</Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">Salve os textos atuais do anúncio para reutilizar em outras campanhas.</Dialog.Description>
              </div>
              <input ref={inputRef} aria-label="Nome do texto salvo" placeholder="Nome do texto salvo" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} className={cn(field, "w-full")} />
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Dialog.Close disabled={busy} className={cn(buttonVariants({ variant: "outline" }), "px-4")}>Cancelar</Dialog.Close>
                <Button type="submit" className="border-0 px-4" disabled={!name.trim() || busy}>{busy && <Loader2 className="animate-spin" />}Salvar</Button>
              </div>
            </form>
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

// Defensive Anti-Spy / Anti-Clone protection of the landing page (no cloaking or hiding from the Meta Ad Library)
function ProtectionCard({
  protections,
  value,
  destinationUrl,
  onChange,
}: {
  protections: ProtectionOpt[];
  value: Draft["protection"];
  destinationUrl: string;
  onChange: (p: Draft["protection"]) => void;
}) {
  const selected = value ? protections.find((p) => p.id === value.id) ?? null : null;
  const hasUrl = destinationUrl.trim().length > 0;
  const domainOk = selected && hasUrl ? urlMatchesAllowedDomains(destinationUrl, selected.allowedDomains) : null;

  const select = (id: string) => {
    if (!id) return onChange(undefined);
    const p = protections.find((x) => x.id === id);
    if (!p) return onChange(undefined);
    onChange({ id: p.id, tokenPrefix: p.tokenPrefix, antiClone: p.antiClone, antiSpy: p.antiSpy });
  };

  const toggle = (key: "antiClone" | "antiSpy", on: boolean) => {
    if (!value || !selected) return;
    const next = {
      ...value,
      antiClone: value.antiClone && selected.antiClone,
      antiSpy: value.antiSpy && selected.antiSpy,
      [key]: on,
    };
    if (!next.antiClone && !next.antiSpy) return onChange(undefined);
    onChange(next);
  };

  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-2.5">
        <CardTitle icon={<Shield className="size-4 text-primary" />}>
          Proteção Anti-Spy / Anti-Clone
          <InfoTip
            text="Vincula um perfil de proteção da sua página de destino (trava de domínio contra clones e parâmetro defensivo af_p em url_tags). Não oculta anúncios da Meta Ad Library."
            label="Proteção Anti-Spy / Anti-Clone"
          />
        </CardTitle>
        <Link href="/configuracoes/protecao" className="text-xs font-medium text-primary hover:underline">
          Gerenciar perfis
        </Link>
      </div>
      <div className="space-y-3 px-4 pb-4 pt-1">
        <div className="space-y-1.5">
          <Select
            aria-label="Perfil de proteção Anti-Spy / Anti-Clone"
            className={cn(field, "w-full")}
            value={value?.id ?? ""}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">Sem proteção vinculada</option>
            {value && !selected && <option value={value.id}>Perfil indisponível ou pausado</option>}
            {protections.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.allowedDomains.slice(0, 2).join(", ")}{p.allowedDomains.length > 2 ? ` +${p.allowedDomains.length - 2}` : ""})
              </option>
            ))}
          </Select>
          {!protections.length && (
            <p className="text-xs text-muted-foreground">
              Nenhum perfil ativo cadastrado. Crie um perfil em{" "}
              <Link href="/configuracoes/protecao" className="font-medium text-primary hover:underline">Configurações › Proteção</Link>{" "}
              e cole o script na sua página de destino.
            </p>
          )}
        </div>

        {value && !selected && (
          <p role="alert" className="flex items-center gap-1.5 text-xs text-warning">
            <AlertTriangle className="size-3.5 shrink-0" />
            O perfil salvo neste rascunho foi pausado ou removido. Escolha outro perfil ou selecione &quot;Sem proteção vinculada&quot;.
          </p>
        )}

        {value && selected && (
          <div className="space-y-2.5 rounded-[10px] border border-border bg-muted/30 p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className={cn("flex items-center justify-between rounded-lg border p-2.5", !selected.antiClone && "opacity-50")}>
                <span className="text-xs font-medium">Anti-Clone (trava de domínio)</span>
                <Switch
                  on={value.antiClone && selected.antiClone}
                  disabled={!selected.antiClone}
                  onChange={(on) => toggle("antiClone", on)}
                  label="Anti-Clone"
                  className="scale-90"
                />
              </div>
              <div className={cn("flex items-center justify-between rounded-lg border p-2.5", !selected.antiSpy && "opacity-50")}>
                <span className="text-xs font-medium">Anti-Spy (tag <code className="font-mono">{PROTECTION_PARAM}</code>)</span>
                <Switch
                  on={value.antiSpy && selected.antiSpy}
                  disabled={!selected.antiSpy}
                  onChange={(on) => toggle("antiSpy", on)}
                  label="Anti-Spy"
                  className="scale-90"
                />
              </div>
            </div>

            {value.antiClone && selected.antiClone && domainOk === true && (
              <p className="flex items-center gap-1.5 text-xs text-success">
                <CheckCircle2 className="size-3.5 shrink-0" />
                URL de destino compatível com os domínios autorizados ({selected.allowedDomains.join(", ")}).
              </p>
            )}
            {value.antiClone && selected.antiClone && domainOk === false && (
              <p role="alert" className="flex items-center gap-1.5 text-xs text-warning">
                <AlertTriangle className="size-3.5 shrink-0" />
                O domínio da URL de destino não está na lista autorizada deste perfil ({selected.allowedDomains.join(", ")}).
              </p>
            )}
            {value.antiSpy && selected.antiSpy && (
              <p className="text-xs text-muted-foreground">
                Será adicionado <code className="font-mono text-foreground">{PROTECTION_PARAM}={selected.tokenPrefix}</code> automaticamente em <code className="font-mono">url_tags</code> na publicação.
              </p>
            )}
          </div>
        )}

        <p className="text-[11px] text-muted-foreground">
          Protege sua página de destino contra clonagem de domínio e scrapers de terceiros (sem cloaking contra crawlers da Meta). Anúncios ativos permanecem visíveis na Meta Ad Library por exigência da Meta.
        </p>
      </div>
    </section>
  );
}

const DEFAULT_LANG: LanguagesConfig = { enabled: false, defaultLocale: "pt_BR", translations: [] };

function LanguagesBlock({
  value,
  single,
  hasDefault,
  attempted,
  onChange,
}: {
  value: LanguagesConfig | undefined;
  single: boolean;
  hasDefault: boolean;
  attempted: boolean;
  onChange: (next: LanguagesConfig | undefined) => void;
}) {
  const cfg = value ?? DEFAULT_LANG;
  const enabled = cfg.enabled;
  const used = new Set<string>([cfg.defaultLocale, ...cfg.translations.map((x) => x.locale)]);
  const available = META_LOCALES.filter((l) => !used.has(l.code));

  const toggle = (on: boolean) => {
    if (!on) {
      onChange(cfg.translations.length ? { ...cfg, enabled: false } : undefined);
      return;
    }
    const nextTranslations = cfg.translations.length
      ? cfg.translations
      : [{ locale: (META_LOCALES.find((l) => l.code !== cfg.defaultLocale)?.code ?? "en_US") as MetaLocaleCode, primaryText: "", headline: "", description: "", url: "" }];
    onChange({ enabled: true, defaultLocale: cfg.defaultLocale, translations: nextTranslations });
  };

  const setDefaultLocale = (defaultLocale: MetaLocaleCode) => {
    onChange({
      ...cfg,
      defaultLocale,
      translations: cfg.translations.filter((x) => x.locale !== defaultLocale),
    });
  };

  const addTranslation = () => {
    const next = available[0];
    if (!next) return;
    onChange({
      ...cfg,
      enabled: true,
      translations: [...cfg.translations, { locale: next.code, primaryText: "", headline: "", description: "", url: "" }],
    });
  };

  const updateTranslation = (idx: number, patch: Partial<LanguageTranslation>) => {
    onChange({
      ...cfg,
      translations: cfg.translations.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    });
  };

  const removeTranslation = (idx: number) => {
    onChange({
      ...cfg,
      translations: cfg.translations.filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-purple-400/55 bg-purple-400/[0.06] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Switch on={enabled} disabled={single && !enabled} onChange={toggle} label="Idiomas" />
          <IconLanguage className="size-4 shrink-0 text-purple-400" />
          <span className="text-sm font-medium">Idiomas</span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-warning/35 bg-warning/10 px-2 py-0.5 text-[11px] font-semibold leading-none text-warning"><IconFlask className="size-3" />Beta</span>
          <InfoTip text="Envia um anúncio multilíngue oficial da Meta (asset_feed_spec) exibindo a tradução conforme o idioma do usuário." label="Idiomas" />
        </div>
        {enabled && (
          <span className="text-xs text-muted-foreground">
            {cfg.translations.length} {cfg.translations.length === 1 ? "tradução" : "traduções"}
          </span>
        )}
      </div>

      {single && (
        <p className="text-xs text-muted-foreground">
          Anúncios de catálogo, formulário instantâneo ou app usam apenas o idioma padrão na Meta.
        </p>
      )}

      {enabled && !single && (
        <div className="space-y-3 border-t border-purple-400/20 pt-3">
          <div className="grid gap-2 sm:grid-cols-2 sm:items-end">
            <Field label="Idioma padrão (usa os textos principais acima)" hint="Servido como fallback para outros idiomas.">
              <Select
                aria-label="Idioma padrão"
                className={cn(field, "w-full bg-background")}
                value={cfg.defaultLocale}
                onChange={(e) => setDefaultLocale(e.target.value as MetaLocaleCode)}
              >
                {META_LOCALES.map((l) => (
                  <option key={l.code} value={l.code}>{l.label} ({l.code})</option>
                ))}
              </Select>
            </Field>
            {!hasDefault && (
              <p className={cn("text-xs", attempted ? "text-destructive" : "text-warning")}>
                Preencha Texto Principal e Título acima para o idioma padrão.
              </p>
            )}
          </div>

          <div className="space-y-3">
            {cfg.translations.map((tr, idx) => {
              const usedByOthers = new Set<string>([cfg.defaultLocale, ...cfg.translations.filter((_, j) => j !== idx).map((x) => x.locale)]);
              const options = META_LOCALES.filter((l) => l.code === tr.locale || !usedByOthers.has(l.code));
              return (
                <div key={`${tr.locale}-${idx}`} className="space-y-2.5 rounded-lg border border-border bg-background/80 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <Select
                        aria-label={`Idioma da tradução ${idx + 1}`}
                        className={cn(field, "h-8 w-full max-w-xs text-xs")}
                        value={tr.locale}
                        onChange={(e) => updateTranslation(idx, { locale: e.target.value as MetaLocaleCode })}
                      >
                        {options.map((l) => (
                          <option key={l.code} value={l.code}>{l.label} ({l.code})</option>
                        ))}
                      </Select>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Remover idioma ${tr.locale}`}
                      onClick={() => removeTranslation(idx)}
                    >
                      <Tb i="lixeira" className="size-4" />
                    </Button>
                  </div>

                  <div className="space-y-1">
                    <span className="flex items-center justify-between text-xs font-medium">
                      Texto Principal *
                      <Counter n={tr.primaryText.length} />
                    </span>
                    <textarea
                      rows={2}
                      aria-label={`Texto principal (${tr.locale})`}
                      placeholder="Escreva a tradução do texto principal..."
                      className={textBox}
                      value={tr.primaryText}
                      onChange={(e) => updateTranslation(idx, { primaryText: e.target.value })}
                    />
                    {attempted && !tr.primaryText.trim() && (
                      <p className="text-xs text-destructive">Informe o texto principal desta tradução.</p>
                    )}
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <span className="block text-xs font-medium">Título *</span>
                      <input
                        aria-label={`Título (${tr.locale})`}
                        placeholder="Tradução do título"
                        className={cn(field, "w-full")}
                        value={tr.headline}
                        onChange={(e) => updateTranslation(idx, { headline: e.target.value })}
                      />
                      {attempted && !tr.headline.trim() && (
                        <p className="text-xs text-destructive">Informe o título desta tradução.</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <span className="block text-xs font-medium">Descrição (opcional)</span>
                      <input
                        aria-label={`Descrição (${tr.locale})`}
                        placeholder="Tradução da descrição"
                        className={cn(field, "w-full")}
                        value={tr.description ?? ""}
                        onChange={(e) => updateTranslation(idx, { description: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="block text-xs font-medium">URL de destino (opcional)</span>
                    <input
                      type="url"
                      aria-label={`URL de destino (${tr.locale})`}
                      placeholder="Deixe vazio para usar a URL padrão acima"
                      className={cn(field, "w-full")}
                      value={tr.url ?? ""}
                      onChange={(e) => updateTranslation(idx, { url: e.target.value })}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {available.length > 0 && cfg.translations.length < 20 && (
            <Button type="button" variant="outline" className="h-8 gap-1.5 px-2.5 text-xs" onClick={addTranslation}>
              <IconPlus className="size-3.5" /> Adicionar tradução
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
