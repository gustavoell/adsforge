"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { Briefcase, ChartNoAxesCombined, Check, ChevronDown, ChevronRight, ChevronsUpDown, CreditCard, Dices, Eye, Folder, Heart, House, LayoutGrid, Layers, Lock, Megaphone, MousePointerClick, Package, Pause, Play, RefreshCw, ShoppingCart, Smartphone, Users, Wand2, X, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_NAME_BYTES, renderName } from "@/lib/naming";
import { bidOptions, coerceBid, currencySymbol } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import { listExistingCampaigns, sincronizarContas, type ExistingCampaign } from "../actions";
import type { Draft, StepProps } from "../types";
import { AccountPicker, Busca, Caixa, caixa, gatilho, pill } from "./account-picker";
import { Dica } from "@/components/dica";
import { NomenclaturaModal, previewVars, type Level } from "./nomenclatura";
import { PAISES } from "./paises";
import { Eyebrow, GerarButton, InfoTip, num, Switch } from "./ui";

// ordem da janela da referência; null = "Em breve" (Tráfego continua disponível no AdsForge)
const OBJETIVOS = [
  ["OUTCOME_AWARENESS", "Reconhecimento", Eye],
  ["OUTCOME_TRAFFIC", "Tráfego", MousePointerClick],
  [null, "Engajamento", Heart],
  ["OUTCOME_LEADS", "Leads", Users],
  [null, "Promoção de App", Smartphone],
  ["OUTCOME_SALES", "Vendas", ShoppingCart],
] as const;
type Obj = NonNullable<(typeof OBJETIVOS)[number][0]>;
type Bid = ReturnType<typeof bidOptions>[number];
type Cat = NonNullable<Draft["specialAdCategories"]>[number];
const CATEGORIAS: [Cat, string, LucideIcon, string][] = [
  ["FINANCIAL_PRODUCTS_SERVICES", "Produtos e serviços financeiros", CreditCard, "Anúncios de cartões de crédito, financiamentos de longo prazo, contas correntes e poupança, serviços de investimento, seguros ou outras oportunidades financeiras relacionadas."],
  ["EMPLOYMENT", "Emprego", Briefcase, "Anúncios de vagas de emprego, estágios, programas de certificação profissional ou outras oportunidades de trabalho relacionadas."],
  ["HOUSING", "Moradia", House, "Anúncios de imóveis à venda ou para alugar, seguro residencial, financiamento imobiliário ou outras oportunidades de moradia relacionadas."],
  ["ISSUES_ELECTIONS_POLITICS", "Questões sociais, eleições ou política", Megaphone, "Anúncios sobre questões sociais (como economia ou direitos civis e sociais), eleições, figuras políticas ou campanhas políticas."],
  ["ONLINE_GAMBLING_AND_GAMING", "Jogos de azar online", Dices, "Anúncios de apostas, cassinos, pôquer, loterias ou outros jogos com dinheiro real."],
];
// rótulos da referência, na ordem da grade
const BID_UI: Record<Bid, string> = { LOWEST_COST_WITHOUT_CAP: "Volume mais alto", COST_CAP: "Meta de custo por resultado", LOWEST_COST_WITH_BID_CAP: "Limite de lance (bid cap)", LOWEST_COST_WITH_MIN_ROAS: "Meta de ROAS" };
const BIDS = Object.keys(BID_UI) as Bid[];
const soon = "inline-flex h-4 items-center rounded-full bg-muted px-1.5 text-[10px] font-medium text-muted-foreground";
// gatilho de 34px da categoria especial e do país
const selecao = "flex h-[34px] min-w-0 items-center justify-between gap-2 rounded-[8px] border border-input bg-transparent px-3 py-2 text-left text-xs shadow-sm outline-none transition-colors hover:bg-accent/40 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60";
const TEXTO_EXISTENTE = "Em vez de criar uma campanha nova, anexa os novos conjuntos e anúncios a uma campanha que já existe no Facebook (preserva o aprendizado).";

// cartão-rádio da referência: bolinha de 16px, ícone azul opcional e título 14/500; travado (campanha existente ou sem criativo) = cadeado, opacidade 60% e fundo apagado
function OptCard({ on, onClick, icon: Icon, title, disabled, locked, tall, children }: { on: boolean; onClick: () => void; icon?: LucideIcon; title: string; disabled?: boolean; locked?: boolean; tall?: boolean; children?: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={onClick} className={cn("flex w-full gap-2 rounded-[10px] border p-3 text-left text-[14px] font-medium outline-none transition-colors duration-150 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed", locked ? "disabled:bg-muted/30 disabled:opacity-60" : "disabled:opacity-50", tall ? "min-h-[72px] items-start" : "min-h-[46px] items-center", on ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border enabled:hover:border-primary/50")}>
      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30", tall && "mt-0.5")}>{on && <span className="size-2 rounded-full bg-primary" />}</span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex items-start gap-1.5">
          {locked && <Lock className="mt-[3px] size-3.5 shrink-0 text-muted-foreground" />}
          {Icon && <Icon className="mt-[3px] size-3.5 shrink-0 text-primary" />}
          <span className="leading-5">{title}</span>
        </span>
        {children}
      </span>
    </button>
  );
}
const bytes = (s: string) => new TextEncoder().encode(s).length;

export function Campanha({ cfg, set, setUI, ui, lk }: StepProps) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const accounts = cfg.accounts ?? [];
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const sym = currencySymbol(lk.accounts.find((a) => a.id === accounts[0]?.adAccountId)?.currency);
  const nivel = cfg.creativeLevel ?? "AD";
  const objective: Obj = cfg.objective ?? "OUTCOME_SALES";
  const bid = coerceBid(objective, cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP");
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  const [nom, setNom] = useState<{ level: Level; id: number; open: boolean }>({ level: "campaign", id: 0, open: false });
  const openNom = (level: Level) => setNom((n) => ({ level, id: n.id + 1, open: true }));
  const ex = cfg.existingCampaign;
  const exOn = !!ex || !!ui.existingOn;
  const mode = ex?.budgetMode ?? budget.mode;
  const multi = accounts.length > 1;
  const ativar = cfg.activateOnPublish ?? false;
  const cats = cfg.specialAdCategories ?? [];
  const bidLocked = !!ex?.bidStrategy; // CBO existente: o lance vem da campanha
  const allowed = bidOptions(objective);
  // como na referência: sem criativo, CBO e ABO ficam travados (só o Catálogo dispensa criativos)
  const semCriativo = !cfg.creatives?.length;
  const requer = semCriativo && (
    <>
      <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Selecione criativos na etapa anterior</span>
      <span className="mt-1.5 inline-flex h-4 items-center gap-0.5 rounded-full border border-muted-foreground/20 bg-muted px-1.5 text-[9px] font-medium text-muted-foreground"><Package className="size-2.5" />Requer criativos</span>
    </>
  );
  // país da categoria especial: desmarcar todas guarda o país e remarcar traz de volta (como na referência)
  const paisGuardado = useRef<string[] | undefined>(undefined);
  const temVariavel = /\{[^}]+\}/.test(naming.campaign);

  // página/Instagram/pixel padrão da conta (o usuário ajusta no passo Conjuntos)
  const mk = (id: string) => {
    const a = lk.accounts.find((x) => x.id === id)!;
    const page = lk.pages.find((p) => p.connectionId === a.connectionId);
    const px = lk.pixels.find((p) => p.adAccountId === id);
    return { adAccountId: id, pageId: page?.fbPageId ?? "", ...(page?.igId ? { instagramId: page.igId } : {}), ...(px ? { pixelId: px.fbPixelId } : {}) };
  };
  // campanha existente só vale com exatamente 1 conta: qualquer outra seleção a descarta
  const setAccounts = (list: typeof accounts) => {
    if (list.length !== 1 && exOn) { set({ accounts: list, existingCampaign: undefined }); setUI({ existingOn: false }); }
    else set({ accounts: list, ...(ex ? { existingCampaign: undefined } : {}) }); // trocar a conta invalida a campanha escolhida
  };
  // lance que o objetivo novo não aceita volta a "Volume mais alto" e o valor dele é apagado
  const setObjective = (o: Obj) => {
    const nb = coerceBid(o, bid);
    set({ objective: o, bidStrategy: nb, ...(nb !== bid ? { roasGoal: undefined, ...(bid === "COST_CAP" || bid === "LOWEST_COST_WITH_BID_CAP" ? { bidAmount: undefined } : {}) } : {}) });
  };
  // com campanha existente o campo mostra o nome dela (só leitura)
  const nome = ex ? ex.name : renderName(naming.campaign, previewVars(cfg, lk, "campaign", naming.seqStart ?? "1", naming.custom ?? {})).name;

  async function sincronizar() {
    setSyncing(true);
    const ids = accounts.length ? accounts.map((a) => a.adAccountId) : lk.accounts.filter((a) => !a.block).map((a) => a.id);
    const r = await sincronizarContas(ids);
    setSyncing(false);
    setSyncMsg(r.ok ? { ok: true, text: "Contas sincronizadas." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }
  const toggleExisting = (on: boolean) => {
    setUI({ existingOn: on });
    if (!on) set({ existingCampaign: undefined });
    else if (nivel === "CAMPAIGN") set({ creativeLevel: "AD" });
  };
  // clicar de novo na escolhida desmarca
  const pickExisting = (c: ExistingCampaign | null) => {
    if (!c) return set({ existingCampaign: undefined });
    const o = OBJETIVOS.find((x) => x[0] === c.objective)?.[0];
    if (!o) return;
    set({ existingCampaign: { id: c.id, name: c.name, budgetMode: c.budgetMode, bidStrategy: c.budgetMode === "CBO" ? c.bidStrategy : undefined, lifetime: c.lifetime }, objective: o, bidStrategy: coerceBid(o, c.budgetMode === "CBO" && c.bidStrategy && bidOptions(o).includes(c.bidStrategy as Bid) ? (c.bidStrategy as Bid) : bid), budget: { ...budget, mode: c.budgetMode } });
  };

  return (
    <>
      <section className="rounded-[14px] border border-border bg-card">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <h2 className="text-[16px] font-semibold">Configurações da Campanha</h2>
          <ObjectivePicker value={objective} onChange={setObjective} disabled={!!ex} />
        </div>

        <div className="space-y-3 px-4 pb-3.5 pt-2">
          <div className="space-y-2">
            <Eyebrow>Identificação</Eyebrow>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="contas-anuncio" className="text-xs font-medium">Contas de Anúncio *</label>
                <Button type="button" size="sm" variant="outline" className="h-7 w-[102px] gap-1.5 text-xs" title="Sincronizar contas com o Facebook" disabled={syncing} onClick={() => void sincronizar()}><RefreshCw className={syncing ? "animate-spin" : ""} /> Sincronizar</Button>
              </div>
              <AccountPicker
                id="contas-anuncio"
                accounts={lk.accounts}
                selected={accounts.map((a) => a.adAccountId)}
                onChange={(ids) => setAccounts(ids.map((id) => accounts.find((a) => a.adAccountId === id) ?? mk(id)))}
              />
            </div>
            {syncMsg && <p role={syncMsg.ok ? "status" : "alert"} className={`text-xs ${syncMsg.ok ? "text-muted-foreground" : "text-destructive"}`}>{syncMsg.text}</p>}

            {accounts.length > 0 && (
              <div className="space-y-3 rounded-[10px] border border-border bg-card/50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1">
                    {/* clicar no texto liga/desliga, como o <label> da referência */}
                    <label className="text-[14px] font-medium" onClick={() => !multi && toggleExisting(!exOn)}>Adicionar a uma campanha existente</label>
                    <InfoTip text={exOn ? `${TEXTO_EXISTENTE} Cada campanha selecionada recebe a estrutura completa de conjuntos e anúncios configurada no wizard. Segmentação, orçamento e demais configurações de nível campanha serão herdadas da campanha existente.` : TEXTO_EXISTENTE} />
                  </span>
                  {/* campanha existente só com uma conta (regra do AdsForge) */}
                  <Dica text={multi ? "Disponível só com uma conta de anúncio selecionada." : undefined}>
                    <span className="inline-flex"><Switch on={exOn} onChange={toggleExisting} label="Adicionar a uma campanha existente" disabled={multi} /></span>
                  </Dica>
                </div>
                {exOn && accounts.length === 1 && <ExistingPicker key={accounts[0].adAccountId} accountId={accounts[0].adAccountId} chosen={ex} onPick={pickExisting} />}
              </div>
            )}
            {multi && (
              <div role="group" aria-label={`${accounts.length} contas selecionadas`} className="rounded-[8px] border border-primary/20 bg-primary/10 p-2">
                <div className="flex items-center gap-1.5"><Layers className="size-3.5 text-primary" /><span className="text-xs font-medium">{accounts.length} contas selecionadas</span><InfoTip text="Campanhas idênticas serão criadas em cada conta." /></div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="nome-campanha" className="text-xs font-medium">Nome da Campanha *</label>
              {/* "~" quando há variáveis: o tamanho é do nome final, que muda por conta */}
              <span className={cn("text-[10px] tabular-nums", bytes(nome) > 350 ? "text-[#fbbf24]" : "text-muted-foreground")}>{temVariavel && !ex ? "~" : ""}{bytes(nome)}/{MAX_NAME_BYTES}</span>
            </div>
            {/* campo que cresce em várias linhas e "Gerar" fora dele, à direita */}
            <div className="flex flex-wrap items-center gap-2">
              <textarea
                id="nome-campanha" rows={1} spellCheck={false} readOnly={!!ex} placeholder="Digite o nome da campanha..."
                value={ex ? ex.name : naming.campaign}
                onChange={(e) => set({ naming: { ...naming, campaign: e.target.value.replace(/[\r\n]+/g, "") } })}
                onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                className={cn("field-sizing-content min-h-9 min-w-0 grow basis-48 resize-none rounded-[8px] border border-input bg-background p-2 font-mono text-[13px] leading-[1.6] outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", ex && "text-muted-foreground opacity-60")}
              />
              <GerarButton onClick={() => openNom("campaign")} disabled={!!ex}>{ex ? <Lock /> : <Wand2 />} Gerar</GerarButton>
            </div>
          </div>

          <div className="h-px bg-border" />

          <div className="space-y-2">
            <Eyebrow>Tipo de campanha <InfoTip text="CBO (Orçamento de Campanha): o Facebook distribui o orçamento entre os conjuntos. ABO (Orçamento por Conjunto): você define o orçamento de cada conjunto. Catálogo: anúncios dinâmicos a partir do seu catálogo de produtos." /></Eyebrow>
            <div role="radiogroup" aria-label="Tipo de campanha" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <OptCard tall on={mode === "CBO"} disabled={!!ex || semCriativo} locked={!!ex || semCriativo} onClick={() => set({ budget: { ...budget, mode: "CBO" } })} icon={Folder} title="CBO (Orçamento de Campanha)">{requer}</OptCard>
              <OptCard tall on={mode === "ABO"} disabled={!!ex || semCriativo} locked={!!ex || semCriativo} onClick={() => set({ budget: { ...budget, mode: "ABO" } })} icon={LayoutGrid} title="ABO (Orçamento por Conjunto)">{requer}</OptCard>
              <OptCard tall on={false} disabled onClick={() => {}} icon={Package} title="Catálogo"><span className={soon}>Em breve</span></OptCard>
            </div>
          </div>

          <div className="mt-3 space-y-2 border-t border-border pt-3">
            <span className="flex items-center gap-1.5 text-xs font-medium"><ChartNoAxesCombined className="size-4 text-primary" />Estratégia de Lance<InfoTip text="Define como o Facebook dá lances nos leilões de anúncios. Volume mais alto: máximo de resultados com o orçamento. Meta de custo por resultado: o custo médio por resultado fica próximo do valor informado. Limite de lance (bid cap): lance máximo por leilão. Meta de ROAS: retorno mínimo sobre o investimento, entre 0,001 e 1.000." /></span>
            {/* as 4 sempre à vista; as que o objetivo não aceita ficam apagadas */}
            <div role="radiogroup" aria-label="Estratégia de lance" className="grid gap-2 sm:grid-cols-2">
              {BIDS.map((v) => <OptCard key={v} on={bid === v} disabled={bidLocked || !allowed.includes(v)} locked={bidLocked} title={BID_UI[v]} onClick={() => set({ bidStrategy: v, ...(v === "LOWEST_COST_WITH_MIN_ROAS" ? { performanceGoal: "VALUE" as const } : v === "COST_CAP" || v === "LOWEST_COST_WITH_BID_CAP" ? { performanceGoal: "CONVERSIONS" as const } : {}) })} />)}
            </div>
            {objective === "OUTCOME_AWARENESS" && <p className="mt-2 text-[11px] text-muted-foreground">Reconhecimento usa apenas Volume mais alto. Meta de custo por resultado, limite de lance (bid cap) e meta de ROAS não se aplicam a este objetivo.</p>}
            {objective === "OUTCOME_LEADS" && <p className="mt-2 text-[11px] text-muted-foreground">Leads não usa meta de ROAS: ela mede retorno sobre compras, que campanha de captação de contato não gera. Volume mais alto, meta de custo por resultado e limite de lance (bid cap) continuam disponíveis.</p>}
            {(bid === "COST_CAP" || bid === "LOWEST_COST_WITH_BID_CAP") && (
              <div className="space-y-1.5 rounded-[10px] border border-border bg-muted/30 p-3">
                <label htmlFor="valor-lance" className="block text-xs font-medium">{BID_UI[bid]}</label>
                <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{sym}</span><Decimal id="valor-lance" placeholder="100.00" value={cfg.bidAmount} onChange={(v) => set({ bidAmount: v })} /></div>
                <p className="text-[10px] text-muted-foreground">{bid === "COST_CAP" ? "Custo médio próximo a este valor" : "Lance máximo por leilão"}</p>
              </div>
            )}
            {bid === "LOWEST_COST_WITH_MIN_ROAS" && (
              <div className="space-y-1.5 rounded-[10px] border border-border bg-muted/30 p-3">
                <label htmlFor="valor-roas" className="block text-xs font-medium">Meta de ROAS</label>
                <Decimal id="valor-roas" placeholder="1.00" value={cfg.roasGoal} onChange={(v) => set({ roasGoal: v })} />
                <p className="text-[10px] text-amber-400">Requer pixel com dados de valor de compra (value + currency)</p>
              </div>
            )}
          </div>

          {/* com campanha existente a categoria é a dela: fica à vista, travada */}
          {(
            <div className="mt-3 space-y-2 border-t border-border pt-3">
              <Eyebrow>Categoria especial</Eyebrow>
              <div className="flex items-center gap-2">
                <CategoriaPicker disabled={!!ex} value={cats} onChange={(v) => {
                  if (!v.length) { paisGuardado.current = cfg.specialAdCategoryCountry; set({ specialAdCategories: [], specialAdCategoryCountry: undefined }); }
                  else set({ specialAdCategories: v, ...(!cats.length && paisGuardado.current ? { specialAdCategoryCountry: paisGuardado.current } : {}) });
                }} />
                <InfoTip text="Declare se seus anúncios são relacionados a crédito, emprego, moradia, temas sociais, eleições ou política. O Facebook aplica regras de targeting mais rígidas; alguns requisitos variam por país. Se nenhuma das categorias se aplica ao seu anúncio, você não precisa selecionar uma categoria especial." />
              </div>
              {cats.length > 0 && !ex && (
                <div className="space-y-1.5">
                  <span className="flex items-center gap-1 text-xs font-medium">País<InfoTip text="Selecione o país onde a campanha será veiculada. Obrigatório pra categorias especiais: sem ele, o Facebook aceita criar a campanha em PAUSED, mas barra a ativação." /></span>
                  <PaisPicker value={cfg.specialAdCategoryCountry ?? []} onChange={(v) => set({ specialAdCategoryCountry: v })} />
                </div>
              )}
            </div>
          )}

          <div className="h-px bg-border" />
          <div className={cn("mt-4 flex items-center justify-between gap-3 rounded-[10px] border p-3 transition-colors duration-300", ativar ? "border-[#4ade80]/30 bg-[#4ade80]/10" : "border-[#fbbf24]/30 bg-[#fbbf24]/10")}>
            <div className="flex min-w-0 items-center gap-3">
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full transition-colors duration-300", ativar ? "bg-[#4ade80]/20 text-[#4ade80]" : "bg-[#fbbf24]/20 text-[#fbbf24]")}>{ativar ? <Play className="size-4" /> : <Pause className="size-4" />}</span>
              <span className={cn("flex items-center gap-1 text-[14px] font-semibold transition-colors duration-300", ativar ? "text-[#4ade80]" : "text-[#fbbf24]")}>
                {ativar ? "Publicar ativas" : "Publicar pausadas"}
                <InfoTip text={ativar ? "Suas campanhas serão publicadas ativas e começarão a gastar assim que forem aprovadas. Com agendamento, veicularão na data programada." : "Suas campanhas serão publicadas pausadas. Você precisará ativá-las manualmente depois."} />
              </span>
            </div>
            <Switch on={ativar} onChange={(v) => set({ activateOnPublish: v })} label="Publicar ativas" />
          </div>
        </div>
      </section>
      <NomenclaturaModal key={nom.id} open={nom.open} level={nom.level} cfg={cfg} lk={lk} onClose={() => setNom((n) => ({ ...n, open: false }))} onUse={(n) => set({ naming: n })} />
    </>
  );
}

// objetivo no canto do cartão: "Vendas ›" abre a janela "Selecione um objetivo" (sem barra nem rodapé, como na referência)
function ObjectivePicker({ value, onChange, disabled }: { value: Obj; onChange: (v: Obj) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const tip = useRef<HTMLSpanElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [, label, Cur] = OBJETIVOS.find((o) => o[0] === value)!;
  return (
    <>
      <button type="button" aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-[8px] border border-border bg-card px-3 py-1.5 text-[14px] outline-none transition-all duration-150 hover:border-primary/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60">
        <span className="flex size-5 items-center justify-center rounded-full bg-[#4ade80]/10"><Cur className="size-3 text-[#4ade80]" /></span>
        {label}
        <ChevronRight className="size-4 text-muted-foreground" />
      </button>
      <Dialog.Root open={open} onOpenChange={(o, d) => {
        // ao abrir o foco cai no "?" e a dica aparece: o 1º Esc fecha só a dica, o 2º fecha a janela
        if (!o && d.reason === "escape-key" && tip.current?.contains(document.activeElement)) return popup.current?.focus();
        setOpen(o);
      }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup ref={popup} tabIndex={-1} className="fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-center gap-1 pr-6">
              <Dialog.Title className="text-lg font-semibold leading-none">Selecione um objetivo</Dialog.Title>
              <span ref={tip} className="inline-flex"><InfoTip text="Vendas: exibe anúncios para quem tem maior probabilidade de comprar. Reconhecimento: exibe seu anúncio para o maior número de pessoas. Tráfego: leva pessoas ao seu site. Leads: capta cadastros e contatos, otimizando por eventos do seu pixel no site. Os demais objetivos chegam nas próximas atualizações." /></span>
            </div>
            <div role="radiogroup" aria-label="Objetivo" className="grid gap-3 py-4">
              {OBJETIVOS.map(([v, l, Icon]) => {
                if (!v) return (
                  <div key={l} role="radio" aria-checked={false} aria-disabled="true" className="flex cursor-not-allowed items-center gap-3 rounded-[10px] border border-border bg-muted/30 p-3 opacity-50">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Icon className="size-5" /></span>
                    <span className="flex items-center gap-2 text-[16px] font-medium text-muted-foreground">{l}<span className={soon}>Em breve</span></span>
                  </div>
                );
                const on = v === value;
                return (
                  <button key={l} type="button" role="radio" aria-checked={on} onClick={() => { onChange(v); setOpen(false); }} className={cn("flex items-center gap-3 rounded-[10px] border p-3 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/40", on ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border hover:border-primary/50 hover:bg-muted/50")}>
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", on ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground")}><Icon className="size-5" /></span>
                    <span className={cn("flex-1 text-[16px] font-medium", on && "text-primary")}>{l}</span>
                    {on && <Check className="size-5 text-primary" />}
                  </button>
                );
              })}
            </div>
            <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

// "OUTCOME_TRAFFIC" -> "Traffic", como o selo da referência
const objNome = (o: string) => { const s = o.replace(/^OUTCOME_/, "").replace(/_/g, " ").toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };

// campanhas da conta, carregadas no servidor (o token não sai de lá): gatilho + lista com busca, como a de contas
function ExistingPicker({ accountId, chosen, onPick }: { accountId: string; chosen?: { id: string; name: string }; onPick: (c: ExistingCampaign | null) => void }) {
  const [list, setList] = useState<ExistingCampaign[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let vivo = true;
    void listExistingCampaigns(accountId).then((r) => { if (!vivo) return; if (r.ok) setList(r.campaigns); else setErr(r.error); });
    return () => { vivo = false; };
  }, [accountId]);
  if (err) return <p role="alert" className="text-xs text-destructive">{err}</p>;
  const status = list?.find((c) => c.id === chosen?.id)?.status;
  const term = q.trim().toLowerCase();
  const shown = (list ?? []).filter((c) => !term || c.name.toLowerCase().includes(term) || c.id.includes(term));
  return (
    <Popover.Root onOpenChange={(o) => { if (!o) setQ(""); }}>
      <Popover.Trigger disabled={!list} aria-label="Campanha existente" className={gatilho}>
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {!list ? <span className="text-muted-foreground">Carregando campanhas…</span>
            : chosen ? <><span className={cn("size-1.5 shrink-0 rounded-full", status === "ACTIVE" ? "bg-emerald-500" : "bg-amber-500")} /><span className="truncate">{chosen.name}</span></>
            : <span className="text-muted-foreground">Selecione uma campanha…</span>}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={search} className={cn(caixa, "w-max min-w-[var(--anchor-width)] max-w-[calc(100vw-2rem)]")}>
            <Busca ref={search} value={q} onChange={setQ} placeholder="Selecione uma campanha…" />
            <ul role="listbox" aria-label="Campanhas existentes" className="max-h-[300px] overflow-y-auto p-1">
              {shown.map((c) => {
                const ok = OBJETIVOS.some((o) => o[0] === c.objective);
                const on = chosen?.id === c.id;
                return (
                  <li key={c.id} role="option" aria-selected={on} aria-disabled={!ok}>
                    <button type="button" disabled={!ok} title={ok ? undefined : "Objetivo não suportado"} onClick={() => onPick(on ? null : c)} className="flex w-full items-start gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent">
                      <Caixa on={on} className="mt-0.5" />
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="block break-words text-[14px]">{c.name}</span>
                        <span className="flex flex-wrap gap-1">
                          <span className={cn(pill, "border-border bg-background font-mono text-muted-foreground")}>{c.id}</span>
                          <span className={cn(pill, c.status === "ACTIVE" ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-500" : "border-amber-500/20 bg-amber-500/10 text-amber-500")}>{c.status}</span>
                          <span className={cn(pill, "border-border bg-background")}>{objNome(c.objective)}</span>
                          <span className={cn(pill, "border-border bg-background")}>{c.budgetMode}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {!shown.length && <li className="py-6 text-center text-sm">Nenhuma campanha encontrada nessa conta.</li>}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// categoria especial: várias de uma vez, cada uma com a explicação no "?"; a lista fica aberta ao marcar
function CategoriaPicker({ value, onChange, disabled }: { value: Cat[]; onChange: (v: Cat[]) => void; disabled?: boolean }) {
  const nomes = CATEGORIAS.filter(([v]) => value.includes(v)).map(([, l]) => l).join(", ");
  return (
    <Popover.Root>
      <Popover.Trigger aria-label="Categoria especial" disabled={disabled} className={cn(selecao, "h-auto min-h-[34px] flex-1")}>
        <span className={cn("whitespace-normal", !nomes && "text-muted-foreground")}>{nomes || "Declarar categoria se aplicável"}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup className={cn(caixa, "w-[var(--anchor-width)] p-1")}>
            {CATEGORIAS.map(([v, l, Icon, d]) => {
              const on = value.includes(v);
              return (
                <label key={v} className="flex cursor-pointer items-center gap-2.5 rounded-[6px] p-2 transition-colors hover:bg-accent">
                  <input type="checkbox" className="peer sr-only" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])} />
                  <Caixa suave on={on} className="peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40" />
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="text-xs font-medium">{l}</span>
                  <InfoTip text={d} />
                </label>
              );
            })}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// país da categoria especial: lista com busca e bandeira, sem país pré-escolhido; um só país (escolher fecha a lista e troca o anterior)
function PaisPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const term = semAcento(q);
  const shown = term ? PAISES.filter((p) => semAcento(p.nome).includes(term) || p.code.toLowerCase() === term) : PAISES;
  const nomes = PAISES.filter((p) => value.includes(p.code)).map((p) => `${p.flag} ${p.nome}`).join(", ");
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(""); }}>
      <Popover.Trigger aria-label="País" className={cn(selecao, "h-9 w-full bg-input/30 text-[14px] shadow-xs")}>
        <span className={cn("truncate", !nomes && "text-muted-foreground")}>{nomes || "Selecione seu país"}</span>
        <ChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={search} className={cn(caixa, "w-max min-w-[260px] max-w-[calc(100vw-2rem)]")}>
            <Busca ref={search} value={q} onChange={setQ} placeholder="Buscar país..." />
            <ul role="listbox" aria-label="Países" className="max-h-[300px] overflow-y-auto p-1">
              {shown.map((p) => {
                const on = value.includes(p.code);
                return (
                  <li key={p.code} role="option" aria-selected={on}>
                    <button type="button" onClick={() => { onChange([p.code]); setOpen(false); setQ(""); }} className="flex h-9 w-full items-center gap-2 rounded-[6px] px-2 text-left text-[14px] transition-colors hover:bg-accent">
                      <span aria-hidden>{p.flag}</span>
                      <span className="min-w-0 flex-1 truncate">{p.nome}</span>
                      {on && <Check className="size-4 shrink-0 text-primary" />}
                    </button>
                  </li>
                );
              })}
              {!shown.length && <li className="py-6 text-center text-[14px] text-muted-foreground">Nenhum país encontrado</li>}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// valor do lance com teclado decimal (aceita vírgula); o rascunho guarda número
function Decimal({ value, onChange, ...p }: { value?: number; onChange: (v?: number) => void; id: string; placeholder: string }) {
  const show = (v?: number) => (v === undefined ? "" : String(v));
  const parse = (s: string) => num(s.replace(",", "."));
  const [t, setT] = useState(show(value));
  const [prev, setPrev] = useState(value);
  // trocado por fora (preset, campanha existente): o texto acompanha
  if (value !== prev) { setPrev(value); if (parse(t) !== value) setT(show(value)); }
  return (
    <input
      type="text" inputMode="decimal" {...p} value={t}
      // vírgula vira ponto enquanto digita; letras são ignoradas (como na referência)
      onChange={(e) => { const s = e.target.value.replace(/,/g, ".").replace(/[^\d.-]/g, ""); setT(s); onChange(parse(s)); }}
      className="block h-8 w-[120px] rounded-[8px] border border-input bg-input/30 px-3 text-[14px] outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
    />
  );
}
