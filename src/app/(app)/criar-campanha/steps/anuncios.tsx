"use client";
import { ChevronDown, Eye, EyeOff, FileText, Film, Link2, Plus, Tag, ThumbsUp, Type, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Draft, StepProps } from "../types";
import { NomenclaturaModal } from "./nomenclatura";
import { area, field, Field, InfoTip, InlineGerar, Section, Switch } from "./ui";
import { Select } from "@/components/app/select";

const CTAS: Record<string, string> = {
  LEARN_MORE: "Saiba mais", SHOP_NOW: "Comprar agora", SIGN_UP: "Cadastre-se", CONTACT_US: "Fale conosco", GET_OFFER: "Obter oferta",
  BOOK_TRAVEL: "Reservar", DOWNLOAD: "Baixar", SUBSCRIBE: "Inscrever-se", WATCH_MORE: "Assistir mais", NO_BUTTON: "Sem botão",
};
const MAX_PRIMARY = 125; // acima disso o feed corta o texto, mas a Meta ainda aceita
const URL_VARS = ["{{campaign.name}}", "{{campaign.id}}", "{{adset.name}}", "{{adset.id}}", "{{ad.name}}", "{{ad.id}}", "{{placement}}", "{{site_source_name}}"];
const UTM_PADRAO = "utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&utm_term={{placement}}";

const Rotulo = ({ children, info }: { children: React.ReactNode; info: string }) => <span className="flex items-center gap-1.5 text-xs font-medium">{children}<InfoTip text={info} /></span>;

const Counter = ({ n }: { n: number }) => <span className={cn("text-[11px] tabular-nums", n > MAX_PRIMARY ? "text-amber-500" : "text-muted-foreground")}>{n}/{MAX_PRIMARY}</span>;

// lista de textos com adicionar/remover; linhas vazias ficam só na tela (o rascunho guarda só as preenchidas)
function ListField({ label, hint, items, onChange, counter }: { label: string; hint?: string; items: string[]; onChange: (v: string[]) => void; counter?: boolean }) {
  const [rows, setRows] = useState(items.length ? items : [""]);
  const push = (next: string[]) => { setRows(next); onChange(next.filter((s) => s.trim())); };
  return (
    <div className="space-y-1.5">
      <span className="text-xs font-medium">{label}</span>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <div className="w-full space-y-0.5">
            <textarea rows={2} aria-label={`${label} ${i + 1}`} value={r} onChange={(e) => push(rows.map((x, j) => (j === i ? e.target.value : x)))} className={`${area} min-h-12`} />
            {counter && <div className="text-right"><Counter n={r.length} /></div>}
          </div>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remover ${label} ${i + 1}`} disabled={rows.length === 1 && !r} onClick={() => push(rows.length === 1 ? [""] : rows.filter((_, j) => j !== i))}><X /></Button>
        </div>
      ))}
      <Button type="button" size="xs" variant="outline" onClick={() => push([...rows, ""])}><Plus /> Adicionar</Button>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Anuncios({ cfg, set, lk }: StepProps) {
  const t = cfg.texts ?? { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" };
  const setT = (p: Partial<typeof t>) => set({ texts: { ...t, ...p } });
  const [ver, setVer] = useState(0); // remonta as listas quando um preset as substitui
  const [multi, setMulti] = useState(() => t.primaryTexts.length > 1 || t.headlines.length > 1 || t.descriptions.length > 1);
  const [advOpen, setAdvOpen] = useState(!!cfg.urlTags);
  const [nom, setNom] = useState({ id: 0, open: false });
  const [prevOpen, setPrevOpen] = useState(false);
  const tagsRef = useRef<HTMLTextAreaElement>(null);
  const accounts = cfg.accounts ?? [];
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  const one = (v: string) => (v.trim() ? [v] : []);
  const toggleMulti = (on: boolean) => {
    setMulti(on);
    if (!on) { setT({ primaryTexts: t.primaryTexts.slice(0, 1), headlines: t.headlines.slice(0, 1), descriptions: t.descriptions.slice(0, 1) }); setVer(ver + 1); }
  };
  const tags = cfg.urlTags ?? "";
  const setTags = (v: string) => set({ urlTags: v.replace(/[\r\n]+/g, "") || undefined });
  const insertVar = (v: string) => {
    const el = tagsRef.current;
    const a = el?.selectionStart ?? tags.length, b = el?.selectionEnd ?? tags.length;
    setTags(tags.slice(0, a) + v + tags.slice(b));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + v.length, a + v.length); });
  };

  const a0 = accounts[0];
  const info0 = lk.accounts.find((x) => x.id === a0?.adAccountId);
  const page0 = lk.pages.find((p) => p.fbPageId === a0?.pageId && p.connectionId === info0?.connectionId);
  const media0 = lk.media.find((m) => m.id === cfg.creatives?.[0]);

  return (
    <div className="max-w-[670px] space-y-3">
        <Section title="Páginas" icon={FileText}>
          {accounts.length === 0 && <p className="text-[14px] text-muted-foreground">Nenhuma conta selecionada.</p>}
          <ul className="space-y-2">
            {accounts.map((a) => {
              const info = lk.accounts.find((x) => x.id === a.adAccountId);
              const pages = lk.pages.filter((p) => p.connectionId === info?.connectionId);
              return (
                <li key={a.adAccountId} className="space-y-2 rounded-[10px] border border-white/10 bg-white/[0.02] p-3">
                  <div className="flex items-baseline justify-between gap-2"><span className="text-[14px] font-medium">{info?.name ?? a.adAccountId}</span><span className="font-mono text-[11px] text-muted-foreground">{a.adAccountId}</span></div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Field label="Página *">
                      <Select className={`${field} w-full`} value={a.pageId} onChange={(e) => { const p = pages.find((x) => x.fbPageId === e.target.value); patchAcc(a.adAccountId, { pageId: e.target.value, instagramId: p?.igId ?? undefined }); }}>
                        <option value="">Selecione…</option>
                        {pages.map((p) => <option key={p.id} value={p.fbPageId}>{p.name}</option>)}
                      </Select>
                    </Field>
                    <Field label="Instagram (opcional)">
                      <Select className={`${field} w-full`} value={a.instagramId ?? ""} onChange={(e) => patchAcc(a.adAccountId, { instagramId: e.target.value || undefined })}>
                        <option value="">Automático (Instagram da página)</option>
                        {pages.filter((p) => p.igId).map((p) => <option key={p.id} value={p.igId!}>{p.igUser ?? p.igId}</option>)}
                      </Select>
                    </Field>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Nome do Anúncio" icon={Tag} info="Se vazio, usa o nome do arquivo. Gerar abre o montador de nomes.">
          <div className="relative">
            <input aria-label="Nome do anúncio" placeholder="Digite aqui" className={`${field} w-full pr-24 font-mono`} value={naming.ad} onChange={(e) => set({ naming: { ...naming, ad: e.target.value } })} />
            <InlineGerar title="Montar nome com variáveis" onClick={() => setNom((n) => ({ id: n.id + 1, open: true }))} />
          </div>
          <NomenclaturaModal key={nom.id} open={nom.open} level="ad" cfg={cfg} lk={lk} onClose={() => setNom((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
        </Section>

        <Section title="Conteúdo do Anúncio" icon={Type}
          right={
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch on={multi} onChange={toggleMulti} label="Variações de texto" />Variações de texto</label>
              <Select aria-label="Preset de textos" className={`${field} h-8 w-[150px] text-[12px]`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { const d = p.data as Draft["texts"]; set({ texts: d }); setMulti(!!d && (d.primaryTexts.length > 1 || d.headlines.length > 1 || d.descriptions.length > 1)); setVer(ver + 1); } }}>
                <option value="">Preset de textos</option>
                {lk.presets.filter((p) => p.kind === "text").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <button type="button" aria-pressed={prevOpen} aria-label={prevOpen ? "Ocultar prévia do anúncio" : "Ver prévia do anúncio"} title={prevOpen ? "Ocultar prévia" : "Ver prévia"} onClick={() => setPrevOpen(!prevOpen)} className="flex size-8 items-center justify-center rounded-[8px] border border-white/13 bg-white/[0.04] text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground">{prevOpen ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
            </div>
          }
          hint={multi ? "Adicione mais de uma opção; a Meta testa as combinações." : undefined}>
          {multi ? (
            <>
              <ListField key={`p${ver}`} label="Texto principal" counter items={t.primaryTexts} onChange={(primaryTexts) => setT({ primaryTexts })} />
              <ListField key={`h${ver}`} label="Título" items={t.headlines} onChange={(headlines) => setT({ headlines })} />
              <ListField key={`d${ver}`} label="Descrição" items={t.descriptions} onChange={(descriptions) => setT({ descriptions })} />
            </>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <span className="flex items-center justify-between"><Rotulo info="Texto acima da imagem ou vídeo. Até 125 caracteres aparecem sem corte.">Texto Principal</Rotulo><Counter n={(t.primaryTexts[0] ?? "").length} /></span>
                <textarea rows={3} aria-label="Texto principal" placeholder="Escreva o texto principal do seu anúncio..." className={area} value={t.primaryTexts[0] ?? ""} onChange={(e) => setT({ primaryTexts: one(e.target.value) })} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Rotulo info="Aparece em negrito abaixo da mídia.">Título</Rotulo><input aria-label="Título" placeholder="Digite aqui" className={`${field} w-full`} value={t.headlines[0] ?? ""} onChange={(e) => setT({ headlines: one(e.target.value) })} /></div>
                <div className="space-y-1"><Rotulo info="Texto curto abaixo do título; nem todo posicionamento mostra.">Descrição</Rotulo><input aria-label="Descrição" placeholder="Escreva uma descrição..." className={`${field} w-full`} value={t.descriptions[0] ?? ""} onChange={(e) => setT({ descriptions: one(e.target.value) })} /></div>
              </div>
            </div>
          )}
          <div className="grid gap-3 border-t border-white/8 pt-3 sm:grid-cols-[1fr_auto]">
            <div className="space-y-1 sm:col-span-2"><Rotulo info="Página que abre ao clicar no anúncio (http:// ou https://).">URL de Destino *</Rotulo><input type="url" aria-label="URL de destino" className={`${field} w-full`} value={t.url} onChange={(e) => setT({ url: e.target.value })} placeholder="https://seusite.com/oferta" /></div>
            <div className="space-y-1"><Rotulo info="Endereço curto mostrado no anúncio no lugar da URL completa.">Link de exibição</Rotulo><input aria-label="Link de exibição" className={`${field} w-full`} value={t.displayLink ?? ""} onChange={(e) => setT({ displayLink: e.target.value || undefined })} placeholder="seu-site.com" /></div>
            <div className="space-y-1"><Rotulo info="Texto do botão do anúncio.">Botão de Ação (CTA)</Rotulo>
              <Select aria-label="Botão de Ação (CTA)" className={`${field} w-[150px]`} value={t.cta} onChange={(e) => setT({ cta: e.target.value })}>{Object.entries(CTAS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
            </div>
          </div>
          {accounts.length > 0 && (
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
        </Section>

        <Section title="Configurações Avançadas"
          right={<button type="button" aria-expanded={advOpen} aria-label="Mostrar configurações avançadas" onClick={() => setAdvOpen(!advOpen)} className="rounded-md p-1 text-muted-foreground hover:text-foreground"><ChevronDown className={cn("size-4 transition-transform", advOpen && "rotate-180")} /></button>}>
          {advOpen && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Rotulo info="Parâmetros adicionados ao fim da URL de destino (UTM) para medir os resultados.">Parâmetros de URL</Rotulo>
                <span className="text-[11px] tabular-nums text-muted-foreground">{tags.length}/1000</span>
              </div>
              <textarea ref={tagsRef} rows={3} maxLength={1000} aria-label="Parâmetros de URL" className={`${area} font-mono`} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="utm_source=facebook&utm_medium=paid" />
              <div className="text-[11px] text-muted-foreground">Variáveis disponíveis · Facebook</div>
              <div className="flex flex-wrap gap-1.5" aria-label="Variáveis">
                {URL_VARS.map((v) => <button key={v} type="button" onClick={() => insertVar(v)} className="rounded-full border border-white/13 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] transition-colors hover:border-primary hover:text-primary">{v}</button>)}
              </div>
              <Button type="button" size="xs" variant="outline" onClick={() => setTags(UTM_PADRAO)}>Usar padrão UTM</Button>
            </div>
          )}
        </Section>

      {prevOpen && <aside aria-label="Prévia do anúncio" className="animate-in fade-in-0 duration-150">
        <div className="overflow-hidden rounded-xl border border-white/10 bg-card">
          <div className="flex items-center gap-2 p-3">
            <span className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground"><ThumbsUp className="size-4" /></span>
            <div className="min-w-0">
              <div className="truncate text-[14px] font-medium">{page0?.name ?? "Nome da página"}</div>
              <div className="text-[11px] text-muted-foreground">Patrocinado</div>
            </div>
          </div>
          <p className="whitespace-pre-wrap px-3 pb-2 text-[14px]">{t.primaryTexts[0] ?? "O texto principal aparece aqui."}</p>
          <div className="flex aspect-square items-center justify-center bg-muted text-muted-foreground">
            {media0?.thumb ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={media0.thumb} alt={media0.name} className="size-full object-cover" /> : <Film className="size-8" />}
          </div>
          <div className="flex items-center justify-between gap-2 bg-muted/30 p-3">
            <div className="min-w-0">
              <div className="truncate text-xs uppercase text-muted-foreground">{t.displayLink || (t.url ? t.url.replace(/^https?:\/\//, "").split("/")[0] : "seusite.com.br")}</div>
              <div className="truncate text-[14px] font-medium">{t.headlines[0] ?? "Título do anúncio"}</div>
              {t.descriptions[0] && <div className="truncate text-[11px] text-muted-foreground">{t.descriptions[0]}</div>}
            </div>
            {t.cta !== "NO_BUTTON" && <span className="shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-xs font-medium">{CTAS[t.cta] ?? t.cta}</span>}
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Prévia ilustrativa com o primeiro criativo e os primeiros textos.</p>
      </aside>}
    </div>
  );
}
