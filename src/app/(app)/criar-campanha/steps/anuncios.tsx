"use client";
import { Dialog } from "@base-ui/react/dialog";
import { AppWindow, ChevronDown, ChevronRight, Link2, Loader2, Plus, Save, Trash2, Wand2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { urlIssue } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import type { Draft, StepProps } from "../types";
import { NomenclaturaModal } from "./nomenclatura";
import { salvarPresetTexto } from "./preset-actions";
import { Facebook, InstagramPicker, PaginaPicker } from "./pagina-picker";
import { area, field, Field, GerarButton, InfoTip, Switch } from "./ui";
import { Select } from "@/components/app/select";

// rótulos e ordem da referência; um valor fora da lista (rascunho antigo, ex.: NO_BUTTON) continua aparecendo
const CTAS: Record<string, string> = {
  SUBSCRIBE: "Assinar", WATCH_MORE: "Assistir Mais", DOWNLOAD: "Baixar", SIGN_UP: "Cadastrar", APPLY_NOW: "Candidatar-se Agora",
  SHOP_NOW: "Comprar Agora", BUY_NOW: "Comprar Agora", MESSAGE_PAGE: "Enviar Mensagem", CONTACT_US: "Fale Conosco",
  WHATSAPP_MESSAGE: "Mensagem no WhatsApp", GET_OFFER: "Obter Oferta", ORDER_NOW: "Pedir Agora", BOOK_NOW: "Reservar Agora",
  LEARN_MORE: "Saiba Mais", GET_QUOTE: "Solicitar Orçamento", SEE_DETAILS: "Ver Detalhes",
};
const MAX_PRIMARY = 125; // acima disso o feed corta o texto, mas a Meta ainda aceita
const MAX_TITULO = 255;
const MAX_OPCOES = 5; // a Meta aceita até 5 textos por campo nas variações
const URL_VARS = ["{{campaign.name}}", "{{campaign.id}}", "{{adset.name}}", "{{adset.id}}", "{{ad.name}}", "{{ad.id}}", "{{placement}}", "{{site_source_name}}"];
const INFO = {
  principal: "O texto principal aparece acima da mídia do anúncio. O máximo recomendado é 125 caracteres: acima disso a Meta encurta a exibição com \"ver mais\".",
  titulo: "Aparece em destaque abaixo da mídia.",
  descricao: "Texto adicional (nem sempre visível).",
  // o AdsForge não troca variáveis próprias nos parâmetros: só as do Facebook
  params: "Parâmetros acrescentados à URL de destino para rastrear a campanha. Todo texto é enviado exatamente como você escreveu, exceto as variáveis de \"Variáveis disponíveis\", que o Facebook troca por valores automáticos.",
  vars: "As variáveis do Facebook são resolvidas na entrega do anúncio. Variáveis fora desta lista seguem intactas na URL.",
};
const cartao = "rounded-[14px] border border-border bg-card";
const caixaTexto = cn(area, "block min-h-16 px-3 py-2 leading-5"); // textarea de 64px, padding 8×12, entrelinha 20; block: sem sobra de linha embaixo

const Titulo = ({ icon, className, children }: { icon?: React.ReactNode; className?: string; children: React.ReactNode }) => <h2 className={cn("flex items-center gap-2 text-[16px] font-semibold leading-6", className)}>{icon}{children}</h2>;

const Rotulo = ({ children, info }: { children: React.ReactNode; info: string }) => <span className="flex items-center gap-2 text-[14px] font-medium leading-none">{children}<InfoTip text={info} /></span>;

// acima do limite fica âmbar, sem travar
const Counter = ({ n, max = MAX_PRIMARY }: { n: number; max?: number }) => <span className={cn("text-[10px] tabular-nums", n > max ? "font-medium text-[#fbbf24]" : "text-muted-foreground")}>{n}/{max}</span>;

// até 5 opções com índice "n/5" e lixeira a partir de 2; linhas vazias ficam só na tela (o rascunho guarda só as preenchidas)
function ListField({ label, info, items, onChange, max, input, placeholder }: { label: string; info: string; items: string[]; onChange: (v: string[]) => void; max?: number; input?: boolean; placeholder?: string }) {
  const [rows, setRows] = useState(items.length ? items : [""]);
  const push = (next: string[]) => { setRows(next); onChange(next.filter((s) => s.trim())); };
  return (
    <div className="space-y-2">
      <Rotulo info={info}>{label}</Rotulo>
      {rows.map((r, i) => {
        const p = { "aria-label": `${label} ${i + 1}`, placeholder, value: r, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => push(rows.map((x, j) => (j === i ? e.target.value : x))) };
        return (
          <div key={i} className="flex items-start gap-2">
            <span className="w-8 shrink-0 pt-2 text-xs text-muted-foreground">{i + 1}/{MAX_OPCOES}</span>
            <div className="min-w-0 flex-1 space-y-1">
              {input ? <input {...p} maxLength={max === MAX_TITULO ? MAX_TITULO : undefined} className={cn(field, "w-full")} /> : <textarea rows={2} {...p} className={caixaTexto} />}
              {max && <div className="text-right"><Counter n={r.length} max={max} /></div>}
            </div>
            {rows.length > 1 && <Button type="button" size="icon" variant="ghost" aria-label={`Remover ${label} ${i + 1}`} onClick={() => push(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>}
          </div>
        );
      })}
      {rows.length < MAX_OPCOES && <Button type="button" variant="outline" className="h-8 gap-1.5 px-2.5" onClick={() => push([...rows, ""])}><Plus className="size-3" /> Adicionar opção</Button>}
    </div>
  );
}

// `tentou`: o usuário clicou em "Criar Campanha" com pendência; os campos obrigatórios passam a mostrar o erro
export function Anuncios({ cfg, set, lk, tentou }: StepProps & { tentou?: boolean }) {
  const t = cfg.texts ?? { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" };
  const setT = (p: Partial<typeof t>) => set({ texts: { ...t, ...p } });
  const [ver, setVer] = useState(0); // remonta as listas quando um preset as substitui
  const [multi, setMulti] = useState(() => t.primaryTexts.length > 1 || t.headlines.length > 1 || t.descriptions.length > 1);
  const [advOpen, setAdvOpen] = useState(false);
  const [varsOpen, setVarsOpen] = useState(true);
  const [urlTocada, setUrlTocada] = useState(false); // como na referência, o erro da URL só aparece depois de sair do campo
  const [nom, setNom] = useState({ id: 0, open: false });
  const tagsRef = useRef<HTMLTextAreaElement>(null);
  const accounts = cfg.accounts ?? [];
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  const one = (v: string) => (v.trim() ? [v] : []);
  // como na referência, o modo simples e o de variações guardam textos separados; só o visível vai para o rascunho
  const guardado = useRef<{ simples?: Pick<typeof t, "primaryTexts" | "headlines" | "descriptions">; variacoes?: Pick<typeof t, "primaryTexts" | "headlines" | "descriptions"> }>({});
  const toggleMulti = (on: boolean) => {
    setMulti(on);
    const atual = { primaryTexts: t.primaryTexts, headlines: t.headlines, descriptions: t.descriptions };
    guardado.current[on ? "simples" : "variacoes"] = atual;
    // 1ª vez nas variações: começa com o texto do modo simples
    setT(guardado.current[on ? "variacoes" : "simples"] ?? (on ? atual : { primaryTexts: [], headlines: [], descriptions: [] }));
    setVer(ver + 1);
  };
  const tags = cfg.urlTags ?? "";
  const setTags = (v: string) => set({ urlTags: v.replace(/[\r\n]+/g, "") || undefined });
  const insertVar = (v: string) => {
    const el = tagsRef.current;
    const a = el?.selectionStart ?? tags.length, b = el?.selectionEnd ?? tags.length;
    setTags(tags.slice(0, a) + v + tags.slice(b));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + v.length, a + v.length); });
  };

  const textPresets = lk.presets.filter((p) => p.kind === "text");
  // erro da URL depois de sair do campo ou de tentar criar; a partir daí atualiza a cada tecla
  const urlErro = urlTocada || tentou ? urlIssue(t.url) : null;
  const urlRuim = !!urlErro;

  return (
    <div className="space-y-3">
        {/* cabeçalho de 42px (10px em cima, título 24, 8 embaixo) e corpo 8px 16px 16px, como na referência; a coluna ocupa toda a largura */}
        <section className={cartao}>
          <div className="px-4 pb-2 pt-2.5">
            <Titulo icon={<Facebook className="size-4 text-[oklch(0.546_0.245_262.881)]" />}>Páginas</Titulo>
          </div>
          <div className="space-y-2 px-4 pb-4 pt-2">
            {accounts.length > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-medium">Páginas por Conta *</span>
                <span className="text-xs text-muted-foreground">{accounts.filter((a) => a.pageId).length}/{accounts.length} configurados</span>
              </div>
            )}
            {accounts.length === 0 && <p className="text-[14px] text-muted-foreground">Nenhuma conta selecionada.</p>}
            <ul className="space-y-2">
              {accounts.map((a) => {
                const info = lk.accounts.find((x) => x.id === a.adAccountId);
                const pages = lk.pages.filter((p) => p.connectionId === info?.connectionId);
                const semPagina = !!tentou && !a.pageId;
                return (
                  <li key={a.adAccountId} className={cn("flex flex-col gap-2 rounded-[8px] border px-3 py-2.5", a.pageId ? "border-emerald-400/30 bg-emerald-400/5" : "border-border")}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><span className="block truncate text-[14px] font-medium">{info?.name ?? a.adAccountId}</span><span className="block text-[10px] text-muted-foreground">ID {info?.fbId?.replace(/^act_/, "") ?? a.adAccountId}</span></div>
                      {a.pageId && <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">Completo</span>}
                    </div>
                    <div className="space-y-1">
                      {/* sem escolha de Instagram a Meta já usa o da página: escolher a página não mexe nele */}
                      <PaginaPicker pages={pages} value={a.pageId} invalid={semPagina} onPick={(p) => patchAcc(a.adAccountId, { pageId: p.fbPageId })} />
                      {semPagina && <p className="text-xs text-[rgb(234,81,83)]">Selecione uma página do Facebook</p>}
                    </div>
                    <div className="space-y-1">
                      <span className="flex items-center gap-1.5 text-xs font-medium">Perfis do Instagram<span className="text-[10px] font-normal text-muted-foreground">Opcional</span><InfoTip text="Opcional. Sem seleção, a Meta usa o perfil do Instagram conectado à página do anúncio. Com mais de um perfil, os anúncios alternam entre eles." /></span>
                      <InstagramPicker pages={pages} value={a.instagramId} onChange={(instagramId) => patchAcc(a.adAccountId, { instagramId })} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* cabeçalho de 52px e corpo 0 24px 14px; "Gerar" fora do campo, 8px à direita */}
        <section className={cartao}>
          <div className="flex min-h-[52px] items-center px-4 py-2.5"><Titulo icon={<AppWindow className="size-4 text-foreground" />}>Nome do Anúncio<InfoTip text="Se vazio, usará o nome do arquivo criativo" /></Titulo></div>
          <div className="flex items-center gap-2 px-6 pb-3.5 pt-2">
            <input aria-label="Nome do anúncio" placeholder="Digite aqui" className={cn(field, "h-[39px] min-w-0 flex-1 border-input bg-background px-2 font-mono text-[13px] leading-[1.6]")} value={naming.ad} onChange={(e) => set({ naming: { ...naming, ad: e.target.value } })} />
            <GerarButton onClick={() => setNom((n) => ({ id: n.id + 1, open: true }))}><Wand2 /> Gerar</GerarButton>
          </div>
          <NomenclaturaModal key={nom.id} open={nom.open} level="ad" cfg={cfg} lk={lk} onClose={() => setNom((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
        </section>

        {/* como na referência: cabeçalho de 24px, depois dois blocos (textos | URL e CTA) com 16px por dentro, 24px e uma linha entre eles */}
        <section className={cn(cartao, "flex flex-col gap-6 py-6")}>
          <div className="h-6 px-6"><Titulo className="leading-4" icon={<AppWindow className="size-4 text-foreground" />}>Conteúdo do Anúncio</Titulo></div>
          <div className="space-y-6 px-6">
          <div className="space-y-4">
          <div className="flex items-center justify-end gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch on={multi} onChange={toggleMulti} label="Variações de texto" />Variações de texto</label>
            <SalvarTexto texts={t} />
            {/* extra do AdsForge: só aparece quando há preset de textos salvo */}
            {textPresets.length > 0 && (
              <Select aria-label="Preset de textos" className={`${field} h-8 w-[150px] text-[12px]`} value="" onChange={(e) => { const p = textPresets.find((x) => x.id === e.target.value); if (p) { const d = p.data as Draft["texts"]; set({ texts: d }); setMulti(!!d && (d.primaryTexts.length > 1 || d.headlines.length > 1 || d.descriptions.length > 1)); setVer(ver + 1); } }}>
                <option value="">Preset de textos</option>
                {textPresets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
          </div>
          {multi ? (
            <>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">Forneça até 5 opções por campo.<InfoTip text="A Meta testa as combinações e otimiza qual performa melhor. Os campos são independentes: pode ter 5 textos principais, 4 títulos e 3 descrições." /></p>
              <ListField key={`p${ver}`} label="Texto Principal" info={INFO.principal} max={MAX_PRIMARY} placeholder="Escreva o texto principal do seu anúncio..." items={t.primaryTexts} onChange={(primaryTexts) => setT({ primaryTexts })} />
              <div className="grid gap-4 sm:grid-cols-2">
                <ListField key={`h${ver}`} label="Título" info={INFO.titulo} input max={MAX_TITULO} placeholder="Digite aqui" items={t.headlines} onChange={(headlines) => setT({ headlines })} />
                <ListField key={`d${ver}`} label="Descrição" info={INFO.descricao} input placeholder="Escreva uma descrição..." items={t.descriptions} onChange={(descriptions) => setT({ descriptions })} />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <span className="flex items-center justify-between"><Rotulo info={INFO.principal}>Texto Principal</Rotulo><Counter n={(t.primaryTexts[0] ?? "").length} /></span>
                <textarea rows={2} aria-label="Texto principal" placeholder="Escreva o texto principal do seu anúncio..." className={caixaTexto} value={t.primaryTexts[0] ?? ""} onChange={(e) => setT({ primaryTexts: one(e.target.value) })} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Rotulo info={INFO.titulo}>Título</Rotulo><input aria-label="Título" maxLength={MAX_TITULO} placeholder="Digite aqui" className={`${field} w-full`} value={t.headlines[0] ?? ""} onChange={(e) => setT({ headlines: one(e.target.value) })} /></div>
                <div className="space-y-2"><Rotulo info={INFO.descricao}>Descrição</Rotulo><input aria-label="Descrição" placeholder="Escreva uma descrição..." className={`${field} w-full`} value={t.descriptions[0] ?? ""} onChange={(e) => setT({ descriptions: one(e.target.value) })} /></div>
              </div>
            </>
          )}
          </div>
          <div role="none" className="h-px bg-border" />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 pb-2 md:col-span-2">
              <Rotulo info="Link de destino do anúncio.">URL de Destino *</Rotulo>
              <input type="url" aria-label="URL de destino" aria-invalid={urlRuim || undefined} aria-describedby={urlRuim ? "url-destino-erro" : undefined} className={cn(field, "w-full", urlRuim && "border-[rgb(234,81,83)]")} value={t.url} onChange={(e) => setT({ url: e.target.value })} onBlur={() => setUrlTocada(true)} placeholder="https://yoursite.com/offer" />
              {urlErro && <p id="url-destino-erro" className="text-xs text-[rgb(234,81,83)]">{urlErro}</p>}
            </div>
            <div className="space-y-2 pb-2"><Rotulo info="Texto que aparece no lugar da URL completa.">Link de exibição</Rotulo><input aria-label="Link de exibição" className={`${field} w-full`} value={t.displayLink ?? ""} onChange={(e) => setT({ displayLink: e.target.value || undefined })} placeholder="seu-site.com" /></div>
            <div className="space-y-2 pb-2"><Rotulo info="Texto do botão do anúncio.">Botão de Ação (CTA)</Rotulo>
              <Select aria-label="Botão de Ação (CTA)" alignItemWithTrigger className={field} value={t.cta} onChange={(e) => setT({ cta: e.target.value })}>
                {!CTAS[t.cta] && <option value={t.cta}>{t.cta}</option>}
                {Object.entries(CTAS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </div>
          </div>
          </div>
        </section>

        {/* o cabeçalho inteiro (52px) abre e fecha; seta branca gira em 150 ms e o conteúdo entra sem animação */}
        <section className={cartao}>
          <h2 className="text-[16px] font-semibold leading-6">
            <button type="button" aria-expanded={advOpen} onClick={() => setAdvOpen(!advOpen)} className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-2 rounded-[14px] px-4 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40">
              Configurações Avançadas
              <ChevronDown className={cn("size-4 shrink-0 text-foreground transition-transform duration-150", advOpen && "rotate-180")} />
            </button>
          </h2>
          {advOpen && (
            <div className="space-y-2 px-4 pb-4">
              <Rotulo info={INFO.params}>Parâmetros de URL</Rotulo>
              <textarea ref={tagsRef} rows={2} maxLength={1000} aria-label="Parâmetros de URL" className={cn(caixaTexto, "font-mono")} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="utm_source=FB&utm_campaign={{campaign.id}}" />
              <div className="flex items-center gap-1">
                <button type="button" aria-expanded={varsOpen} onClick={() => setVarsOpen(!varsOpen)} className="flex cursor-pointer items-center gap-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
                  <ChevronRight className={cn("size-3.5 transition-transform duration-200", varsOpen && "rotate-90")} />Variáveis disponíveis
                </button>
                <InfoTip text={INFO.vars} />
              </div>
              {varsOpen && (
                <div className="space-y-1.5 animate-in fade-in-0 slide-in-from-top-2 duration-150">
                  <p className="text-xs font-medium text-muted-foreground">Facebook</p>
                  {/* visual de etiqueta como na referência; o clique ainda insere no cursor (extra do AdsForge) */}
                  <div className="flex flex-wrap gap-1" aria-label="Variáveis do Facebook">
                    {URL_VARS.map((v) => <button key={v} type="button" onClick={() => insertVar(v)} className="rounded-[4px] bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{v}</button>)}
                  </div>
                </div>
              )}
              {/* extra do AdsForge (a referência não tem): fica aqui para não mudar o cartão de conteúdo */}
              {accounts.length > 0 && (
                <details className="pt-2 text-[14px]">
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

// "Salvar texto" (disquete): guarda os textos atuais como preset de textos para reutilizar em outras campanhas
function SalvarTexto({ texts }: { texts: NonNullable<Draft["texts"]> }) {
  const [aberta, setAberta] = useState(false);
  const [nome, setNome] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const vazio = !(texts.primaryTexts.length || texts.headlines.length || texts.descriptions.length);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim() || busy) return;
    setBusy(true);
    setErro(null);
    const r = await salvarPresetTexto({ name: nome, data: texts });
    setBusy(false);
    if (!r.ok) return setErro(r.error);
    setAberta(false);
    setNome("");
    toast.success("Texto salvo");
  }
  return (
    <>
      <Button type="button" variant="outline" size="icon" aria-label="Salvar texto" title={vazio ? "Preencha ao menos um campo de texto para salvar" : "Salvar texto"} disabled={vazio} onClick={() => { setErro(null); setAberta(true); }}><Save /></Button>
      <Dialog.Root open={aberta} onOpenChange={(o) => { if (!busy) setAberta(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup initialFocus={campo} className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-[512px] -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <form onSubmit={salvar} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2 pr-6">
                <Dialog.Title className="text-lg font-semibold leading-none">Salvar texto</Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">Salve os textos atuais do anúncio para reutilizar em outras campanhas.</Dialog.Description>
              </div>
              <input ref={campo} aria-label="Nome do texto salvo" placeholder="Nome do texto salvo" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} className={cn(field, "w-full")} />
              {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Dialog.Close disabled={busy} className={cn(buttonVariants({ variant: "outline" }), "px-4")}>Cancelar</Dialog.Close>
                <Button type="submit" disabled={!nome.trim() || busy}>{busy && <Loader2 className="animate-spin" />}Salvar</Button>
              </div>
            </form>
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
