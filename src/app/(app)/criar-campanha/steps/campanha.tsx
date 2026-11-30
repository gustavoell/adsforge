"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { Briefcase, Check, ChevronDown, ChevronRight, ChevronsUpDown, CreditCard, Dices, Eye, Folder, Globe, Heart, House, LayoutGrid, Layers, Lock, Megaphone, MousePointerClick, Package, Pause, Play, RefreshCw, ShoppingCart, Smartphone, TextCursorInput, Users, Wand2, X, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { Eyebrow, GerarButton, InfoTip, num, Switch, useRealce } from "./ui";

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
  ["EMPLOYMENT", "Emprego", Briefcase, "Anúncios de vagas de emprego, estágios, programas de certificação profissional ou outras oportunidades relacionadas."],
  ["HOUSING", "Moradia", House, "Anúncios de imóveis, seguro residencial, financiamento imobiliário ou outras oportunidades relacionadas."],
  ["ISSUES_ELECTIONS_POLITICS", "Questões sociais, eleições ou política", Megaphone, "Anúncios sobre questões sociais (como a economia, ou direitos civis e sociais), eleições, ou figuras ou campanhas políticas."],
];
// fora da lista da referência, mas rascunhos antigos podem tê-la: só aparece quando já está declarada, para dar para tirar
const ANTIGAS: typeof CATEGORIAS = [["ONLINE_GAMBLING_AND_GAMING", "Jogos de azar online", Dices, "Anúncios de apostas, cassinos, pôquer, loterias ou outros jogos com dinheiro real."]];
// rótulos da referência, na ordem da grade
const BID_UI: Record<Bid, string> = { LOWEST_COST_WITHOUT_CAP: "Volume mais alto", COST_CAP: "Meta de custo por resultado", LOWEST_COST_WITH_BID_CAP: "Limite de lance (bid cap)", LOWEST_COST_WITH_MIN_ROAS: "Meta de ROAS" };
const BIDS = Object.keys(BID_UI) as Bid[];
const soon = "inline-flex h-4 items-center rounded-full border border-transparent bg-muted px-1.5 text-[10px] font-medium text-muted-foreground";
// linha de selos (Em breve, Requer criativos) 6px abaixo do título do cartão
const selos = "mt-1.5 flex flex-wrap items-center gap-1";
// descrição 12/400 abaixo do título do cartão
const desc = "mt-0.5 block text-xs font-normal text-muted-foreground";
// gatilho de 34px da categoria especial e do país (o foco e a transição ficam em cada um)
const selecao = "flex h-[34px] min-w-0 items-center justify-between gap-2 rounded-[8px] border border-input bg-transparent px-3 py-2 text-left text-xs shadow-sm outline-none hover:bg-accent/40 disabled:cursor-not-allowed disabled:opacity-60";
const TEXTO_EXISTENTE = "Em vez de criar uma campanha nova, anexa os novos conjuntos e anúncios a uma campanha que já existe no Facebook (preserva o aprendizado).";

// cartão-rádio da referência: bolinha de 16px (com sombra e o anel de foco), ícone azul opcional e título 14/500; travado (campanha existente ou sem criativo) = cadeado no lugar do ícone, opacidade 60% e fundo apagado
// `tab`: entra no Tab mesmo desmarcado (grupo que começa sem nada marcado)
function OptCard({ on, onClick, icon: Icon, title, disabled, locked, tall, tab, children }: { on: boolean; onClick: () => void; icon?: LucideIcon; title: React.ReactNode; disabled?: boolean; locked?: boolean; tall?: boolean; tab?: boolean; children?: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} tabIndex={on || tab ? 0 : -1} disabled={disabled} onClick={onClick} className={cn("group flex w-full cursor-pointer gap-2 rounded-[10px] border p-3 text-left text-[14px] font-medium outline-none transition-colors duration-150 disabled:cursor-not-allowed", locked ? "disabled:bg-muted/30 disabled:opacity-60" : "disabled:opacity-50", tall ? "items-start" : "min-h-[46px] items-center", on ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border enabled:hover:border-primary/50")}>
      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30 shadow-xs group-focus-visible:border-ring group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50", tall && "mt-0.5")}>{on && <span className="size-2 rounded-full bg-primary" />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-1.5">
          {locked ? <Lock className="mt-[3px] size-3.5 shrink-0 text-muted-foreground" /> : Icon && <Icon className="mt-[3px] size-3.5 shrink-0 text-primary" />}
          <span className="leading-5">{title}</span>
        </span>
        {children}
      </span>
    </button>
  );
}
// radiogroup da referência: só a opção marcada entra no Tab e as setas trocam a opção
function setas(e: React.KeyboardEvent<HTMLElement>) {
  const d = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
  const opts = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]:not(:disabled)")];
  const i = opts.indexOf(e.target as HTMLElement);
  if (!d || i < 0) return;
  e.preventDefault();
  const o = opts[(i + d + opts.length) % opts.length];
  o.focus();
  o.click();
}
const bytes = (s: string) => new TextEncoder().encode(s).length;
// setas horizontais (tabler chart-arrows) da Estratégia de Lance: o lucide não tem esse ícone
const ChartArrows = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M3 18l14 0" /><path d="M9 9l3 3l-3 3" /><path d="M14 15l3 3l-3 3" /><path d="M3 3l0 18" /><path d="M3 12l9 0" /><path d="M18 3l3 3l-3 3" /><path d="M3 6l18 0" />
  </svg>
);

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
      <span className={desc}>Selecione criativos na etapa anterior</span>
      <span className={selos}><span className="inline-flex h-4 items-center gap-0.5 rounded-full border border-muted-foreground/20 bg-muted px-1.5 text-[9px] font-medium text-muted-foreground"><Package className="size-2.5" />Requer criativos</span></span>
    </>
  );
  const leads = objective === "OUTCOME_LEADS";
  // começa sem marcação, como na referência; a escolha fica guardada ao trocar de objetivo e de passo
  const leadSite = ui.leadLocal === "site";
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
      <section className="rounded-[14px] border border-border bg-card shadow-sm transition-shadow duration-200">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <h2 className="text-[16px] font-semibold">Configurações da Campanha</h2>
          <ObjectivePicker value={objective} onChange={setObjective} disabled={!!ex} />
        </div>

        <div className="space-y-3 px-4 pb-3.5 pt-2">
          {/* Leads: só "Conversão no site" existe no AdsForge; o formulário instantâneo fica "Em breve" */}
          {leads && (
            <div className="space-y-1.5 rounded-[8px] border border-border p-3">
              <p id="local-conversao" className="text-xs font-medium">Local de conversão (obrigatório)</p>
              <p className="text-[11px] text-muted-foreground">Onde o lead será capturado. A escolha define o resto da configuração: formulário dentro do Facebook ou pixel e evento no seu site.</p>
              <div role="radiogroup" aria-labelledby="local-conversao" onKeyDown={setas} className="grid gap-2 pt-1 sm:grid-cols-2">
                {/* "Em breve" ao lado do título: o cartão fica com a altura da referência */}
                <OptCard tall on={false} disabled onClick={() => {}} icon={TextCursorInput} title={<>Formulário instantâneo<span className={cn(soon, "ml-2")}>Em breve</span></>}><span className={desc}>O lead preenche um formulário dentro do próprio Facebook, sem sair do anúncio.</span></OptCard>
                <OptCard tall on={leadSite} tab={!leadSite} onClick={() => setUI({ leadLocal: "site" })} icon={Globe} title="Conversão no site"><span className={desc}>O anúncio leva ao seu site e a campanha otimiza por um evento do pixel, como Contato ou Lead.</span></OptCard>
              </div>
            </div>
          )}
          <div className="space-y-3">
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
                <div className="flex items-start justify-between gap-3">
                  <span className="flex items-center gap-1">
                    {/* clicar no texto liga/desliga, como o <label> da referência */}
                    <label className={cn("select-none text-sm font-medium", !multi && "cursor-pointer")} onClick={() => !multi && toggleExisting(!exOn)}>Adicionar a uma campanha existente</label>
                    <InfoTip text={exOn ? `${TEXTO_EXISTENTE} Cada campanha selecionada recebe a estrutura completa de conjuntos e anúncios configurada no wizard. Segmentação, orçamento e demais configurações de nível campanha serão herdadas da campanha existente.` : TEXTO_EXISTENTE} label="Adicionar a uma campanha existente" />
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
              <div role="group" aria-label={`${accounts.length} contas selecionadas`} className="-mt-1.5 rounded-[8px] border border-primary/20 bg-primary/10 p-2">
                <div className="flex items-center gap-1.5"><Layers className="size-3.5 text-primary" /><span className="text-xs font-medium">{accounts.length} contas selecionadas</span><InfoTip text="Campanhas idênticas serão criadas em cada conta." label="Contas selecionadas" /></div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label id="rotulo-nome" className="text-xs font-medium">Nome da Campanha *</label>
              {/* "~" quando há variáveis: o tamanho é do nome final, que muda por conta */}
              <span className={cn("text-[10px] tabular-nums", bytes(nome) > 350 ? "text-[#fbbf24]" : "text-muted-foreground")}>{temVariavel && !ex ? "~" : ""}{bytes(nome)}/{MAX_NAME_BYTES}</span>
            </div>
            {/* campo que cresce em várias linhas e "Gerar" fora dele, à direita */}
            <div className="flex flex-wrap items-center gap-2">
              <NomeCampo value={ex ? ex.name : naming.campaign} readOnly={!!ex} onChange={(v) => set({ naming: { ...naming, campaign: v } })} />
              <GerarButton onClick={() => openNom("campaign")} disabled={!!ex}>{ex ? <Lock /> : <Wand2 />} Gerar</GerarButton>
            </div>
          </div>

          <div className="h-px bg-border" />

          <div className="space-y-2">
            <Eyebrow>Tipo de Campanha <InfoTip text="CBO (Orçamento de Campanha): o Facebook distribui o orçamento entre os conjuntos. ABO (Orçamento por Conjunto): você define o orçamento de cada conjunto. Catálogo: anúncios dinâmicos a partir do seu catálogo de produtos." label="Tipo de Campanha" /></Eyebrow>
            <div role="radiogroup" aria-label="Tipo de campanha" onKeyDown={setas} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <OptCard tall on={mode === "CBO"} disabled={!!ex || semCriativo} locked={!!ex || semCriativo} onClick={() => set({ budget: { ...budget, mode: "CBO" } })} icon={Folder} title="CBO (Orçamento de Campanha)">{requer}</OptCard>
              <OptCard tall on={mode === "ABO"} disabled={!!ex || semCriativo} locked={!!ex || semCriativo} onClick={() => set({ budget: { ...budget, mode: "ABO" } })} icon={LayoutGrid} title="ABO (Orçamento por Conjunto)">{requer}</OptCard>
              <OptCard tall on={false} disabled locked={leads} onClick={() => {}} icon={Package} title="Catálogo">
                {leads ? <span className={desc}>Catálogo não está disponível em Leads: o anúncio de catálogo é montado a partir dos produtos e não tem onde encaixar o formulário instantâneo. Use Orçamento por campanha (CBO) ou por conjunto (ABO).</span> : <span className={selos}><span className={soon}>Em breve</span></span>}
              </OptCard>
            </div>
          </div>

          {/* a caixa e as notas abaixo da grade ficam 20px abaixo dela (a margem colapsa com o space-y-2) */}
          <div className="mt-3 space-y-2 border-t border-border pt-3">
            <span className="flex items-center gap-1.5 text-xs font-medium"><ChartArrows className="size-4 text-primary" />Estratégia de Lance<InfoTip text="Define como o Facebook dá lances nos leilões de anúncios. Volume mais alto: máximo de resultados com o orçamento. Meta de custo por resultado: o custo médio por resultado fica próximo do valor informado. Limite de lance (bid cap): lance máximo por leilão. Meta de ROAS: retorno mínimo sobre o investimento, entre 0,001 e 1.000." label="Estratégia de Lance" /></span>
            {/* as 4 sempre à vista; as que o objetivo não aceita ficam apagadas */}
            <div role="radiogroup" aria-label="Estratégia de lance" onKeyDown={setas} className="grid gap-2 sm:grid-cols-2">
              {BIDS.map((v) => <OptCard key={v} on={bid === v} disabled={bidLocked || !allowed.includes(v)} locked={bidLocked} title={BID_UI[v]} onClick={() => set({ bidStrategy: v, ...(v === "LOWEST_COST_WITH_MIN_ROAS" ? { performanceGoal: "VALUE" as const } : v === "COST_CAP" || v === "LOWEST_COST_WITH_BID_CAP" ? { performanceGoal: "CONVERSIONS" as const } : {}) })} />)}
            </div>
            {objective === "OUTCOME_AWARENESS" && <p className="mt-5 text-[11px] text-muted-foreground">Reconhecimento usa apenas Volume mais alto. Meta de custo por resultado, limite de lance (bid cap) e meta de ROAS não se aplicam a este objetivo.</p>}
            {leads && <p className="mt-5 text-[11px] text-muted-foreground">Leads não usa meta de ROAS: ela mede retorno sobre compras, que campanha de captação de contato não gera. Volume mais alto, meta de custo por resultado e limite de lance (bid cap) continuam disponíveis.</p>}
            {(bid === "COST_CAP" || bid === "LOWEST_COST_WITH_BID_CAP") && (
              <div className="mt-5 space-y-1.5 rounded-[10px] border border-border bg-muted/30 p-3">
                <label htmlFor="valor-lance" className="block text-xs font-medium">{BID_UI[bid]}</label>
                <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{sym}</span><Decimal id="valor-lance" placeholder="100.00" value={cfg.bidAmount} onChange={(v) => set({ bidAmount: v })} /></div>
                <p className="text-[10px] text-muted-foreground">{bid === "COST_CAP" ? "Custo médio próximo a este valor" : "Lance máximo por leilão"}</p>
              </div>
            )}
            {bid === "LOWEST_COST_WITH_MIN_ROAS" && (
              // coluna flex: o mt-1 do aviso soma ao espaço (não colapsa), caixa de 105px como na referência
              <div className="mt-5 flex flex-col space-y-1.5 rounded-[10px] border border-border bg-muted/30 p-3">
                <label htmlFor="valor-roas" className="block text-xs font-medium">Meta de ROAS</label>
                <Decimal id="valor-roas" placeholder="1.00" value={cfg.roasGoal} onChange={(v) => set({ roasGoal: v })} />
                <p className="mt-1 text-[10px] text-[#fbbf24]">Requer pixel com dados de valor de compra (value + currency)</p>
              </div>
            )}
          </div>

          {/* com campanha existente a categoria é a dela: fica à vista, travada */}
          {(
            <div className="mt-3 space-y-2 border-t border-border pt-3">
              <Eyebrow>Categoria especial</Eyebrow>
              <div className="flex items-center gap-1">
                <CategoriaPicker disabled={!!ex} value={cats} onChange={(v) => {
                  if (!v.length) { paisGuardado.current = cfg.specialAdCategoryCountry; set({ specialAdCategories: [], specialAdCategoryCountry: undefined }); }
                  else set({ specialAdCategories: v, ...(!cats.length && paisGuardado.current ? { specialAdCategoryCountry: paisGuardado.current } : {}) });
                }} />
                <InfoTip text="Declare se seus anúncios são relacionados a crédito, emprego, moradia, temas sociais, eleições ou política. O Facebook aplica regras de targeting mais rígidas; alguns requisitos variam por país. Se nenhuma das categorias se aplica ao seu anúncio, você não precisa selecionar uma categoria especial." label="Categoria especial" />
              </div>
              {cats.length > 0 && !ex && (
                <div className="space-y-1.5">
                  <span className="flex items-center gap-1 text-xs font-medium">País<InfoTip text="Selecione o país onde a campanha será veiculada. Obrigatório pra categorias especiais: sem ele, o Facebook aceita criar a campanha em PAUSED, mas barra a ativação." label="País" /></span>
                  <PaisPicker value={cfg.specialAdCategoryCountry ?? []} onChange={(v) => set({ specialAdCategoryCountry: v })} />
                </div>
              )}
            </div>
          )}

          <div className="h-px bg-border" />
          <div className={cn("mt-4 flex items-center justify-between gap-3 rounded-[10px] border p-3 transition-colors duration-300", ativar ? "border-[#4ade80]/30 bg-[#4ade80]/10" : "border-[#fbbf24]/30 bg-[#fbbf24]/10")}>
            <div className="flex min-w-0 items-center gap-3">
              {/* só a caixa tem transição; círculo e texto trocam na hora */}
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", ativar ? "bg-[#4ade80]/20 text-[#4ade80]" : "bg-[#fbbf24]/20 text-[#fbbf24]")}>{ativar ? <Play className="size-4" /> : <Pause className="size-4" />}</span>
              <span className={cn("flex items-center gap-1 text-sm font-semibold", ativar ? "text-[#4ade80]" : "text-[#fbbf24]")}>
                {ativar ? "Publicar ativas" : "Publicar pausadas"}
                <InfoTip text={ativar ? "Suas campanhas serão publicadas ativas e começarão a gastar assim que forem aprovadas. Com agendamento, veicularão na data programada." : "Suas campanhas serão publicadas pausadas. Você precisará ativá-las manualmente depois."} label={ativar ? "Publicar ativas" : "Publicar pausadas"} />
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
  const [dica, setDica] = useState(false); // a dica do "?" abre junto com a janela, como na referência
  const [, label, Cur] = OBJETIVOS.find((o) => o[0] === value)!;
  return (
    <>
      {/* sem classes de foco, como na referência: o Tab mostra o contorno do navegador na cor ring/50 (base do globals.css) */}
      <button type="button" aria-haspopup="dialog" disabled={disabled} onClick={() => { setOpen(true); setDica(true); }} className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-border bg-card px-3 py-1.5 text-[14px] leading-5 transition-all duration-150 hover:border-primary/50 disabled:pointer-events-none disabled:opacity-60">
        <span className="flex size-5 items-center justify-center rounded-full bg-[#4ade80]/10"><Cur className="size-3 text-[#4ade80]" /></span>
        {label}
        <ChevronRight className="size-4 text-muted-foreground" />
      </button>
      <Dialog.Root open={open} onOpenChange={(o, d) => {
        // com a dica aberta o 1º Esc fecha só a dica, o 2º fecha a janela
        if (!o && d.reason === "escape-key" && dica) return setDica(false);
        setOpen(o);
        if (!o) setDica(false); // não fica à vista durante a saída da janela
      }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          {/* como na referência, fechar com mouse, Esc ou escolha não deixa anel no botão */}
          <Dialog.Popup tabIndex={-1} className="fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-center gap-1 pr-6">
              <Dialog.Title className="text-lg font-semibold leading-none">Selecione um objetivo</Dialog.Title>
              <InfoTip open={dica} onOpenChange={setDica} label="Selecione um objetivo" text="Vendas: exibe anúncios para quem tem maior probabilidade de comprar. Reconhecimento: exibe seu anúncio para o maior número de pessoas. Tráfego: leva pessoas ao seu site. Leads: capta cadastros e contatos, otimizando por eventos do seu pixel no site. Os demais objetivos chegam nas próximas atualizações." />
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
                // Dialog.Close: escolher já fecha a janela
                return (
                  <Dialog.Close key={l} role="radio" aria-checked={on} onClick={() => onChange(v)} className={cn("flex cursor-pointer items-center gap-3 rounded-[10px] border p-3 text-left outline-none ring-offset-background transition-colors focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2", on ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border hover:border-primary/50 hover:bg-muted/50")}>
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", on ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground")}><Icon className="size-5" /></span>
                    <span className={cn("flex-1 text-[16px] font-medium", on && "text-primary")}>{l}</span>
                    {on && <Check className="size-5 text-primary" />}
                  </Dialog.Close>
                );
              })}
            </div>
            <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 outline-none ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2"><X className="size-4" /></Dialog.Close>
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
  const status = list?.find((c) => c.id === chosen?.id)?.status;
  const term = q.trim().toLowerCase();
  const shown = (list ?? []).filter((c) => !term || c.name.toLowerCase().includes(term) || c.id.includes(term));
  // só as de objetivo suportado entram no realce; Enter marca/desmarca e a lista continua aberta
  const aptas = shown.filter((c) => OBJETIVOS.some((o) => o[0] === c.objective));
  const { ativo, setAtivo, teclas, lista } = useRealce(aptas.length, (i) => onPick(chosen?.id === aptas[i].id ? null : aptas[i]));
  if (err) return <p role="alert" className="text-xs text-destructive">{err}</p>;
  return (
    <Popover.Root onOpenChange={(o) => { setAtivo(0); if (!o) setQ(""); }}>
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
            <div onKeyDown={teclas}><Busca ref={search} value={q} onChange={(v) => { setQ(v); setAtivo(0); }} placeholder="Selecione uma campanha…" /></div>
            <ul ref={lista} role="listbox" aria-label="Campanhas existentes" className="max-h-[300px] overflow-y-auto">
              {shown.map((c) => {
                const i = aptas.indexOf(c);
                const on = chosen?.id === c.id;
                return (
                  <li key={c.id} role="option" aria-selected={on} aria-disabled={i < 0}>
                    <button type="button" disabled={i < 0} title={i < 0 ? "Objetivo não suportado" : undefined} onMouseMove={() => i >= 0 && setAtivo(i)} onClick={() => onPick(on ? null : c)} className={cn("flex w-full items-start gap-2 rounded-[6px] px-2 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-50", i >= 0 && i === ativo && "bg-accent")}>
                      <Caixa on={on} className="mt-0.5" />
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="block break-words text-[14px]">{c.name}</span>
                        <span className="flex flex-wrap gap-1.5">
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
  // lida ao abrir o passo: desmarcar a antiga não a tira da lista na hora (dá para remarcar e o foco não some)
  const [opcoes] = useState(() => [...CATEGORIAS, ...ANTIGAS.filter(([v]) => value.includes(v))]);
  const nomes = opcoes.filter(([v]) => value.includes(v)).map(([, l]) => l).join(", ");
  return (
    <Popover.Root>
      <Popover.Trigger aria-label="Categoria especial" disabled={disabled} className={cn(selecao, "h-auto min-h-[34px] flex-1 focus-visible:ring-1 focus-visible:ring-ring")}>
        <span className={cn("whitespace-normal", !nomes && "text-muted-foreground")}>{nomes || "Declarar categoria se aplicável"}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup className={cn(caixa, "w-[var(--anchor-width)] space-y-0.5 p-1")}>
            {opcoes.map(([v, l, Icon, d]) => {
              const on = value.includes(v);
              return (
                <label key={v} className="flex cursor-pointer items-center gap-2.5 rounded-[8px] p-2 hover:bg-accent">
                  <input type="checkbox" className="peer sr-only" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])} />
                  <Caixa suave on={on} className="peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40" />
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  {/* nome e "?" juntos: o "?" fica 8px depois do nome, como na referência */}
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="text-xs font-medium leading-tight">{l}</span>
                    <InfoTip text={d} label={l} />
                  </span>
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
  const escolher = (code: string) => { onChange([code]); setOpen(false); setQ(""); };
  const { ativo, setAtivo, teclas, lista } = useRealce(shown.length, (i) => escolher(shown[i].code));
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setAtivo(0); if (!o) setQ(""); }}>
      {/* botão outline da referência: hover input/50 sem fade, texto e chevron (herdam a cor) ficam brancos */}
      <Popover.Trigger aria-label="País" className={cn(selecao, "h-9 w-full cursor-pointer bg-input/30 text-sm shadow-xs transition-[color,box-shadow] hover:bg-input/50 hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", !nomes && "text-muted-foreground")}>
        <span className="truncate">{nomes || "Selecione seu país"}</span>
        <ChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={search} className={cn(caixa, "w-max min-w-[260px] max-w-[calc(100vw-2rem)]")}>
            <div onKeyDown={teclas}><Busca ref={search} value={q} onChange={(v) => { setQ(v); setAtivo(0); }} placeholder="Buscar país..." /></div>
            <ul ref={lista} role="listbox" aria-label="Países" className="max-h-[300px] overflow-y-auto [scrollbar-width:thin]">
              {shown.map((p, i) => {
                const on = value.includes(p.code);
                return (
                  <li key={p.code} role="option" aria-selected={on}>
                    <button type="button" onMouseMove={() => setAtivo(i)} onClick={() => escolher(p.code)} className={cn("flex h-9 w-full items-center gap-2 rounded-[6px] px-2 text-left text-[14px]", i === ativo && "bg-accent")}>
                      <span aria-hidden className="text-base">{p.flag}</span>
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
      // como na referência: a vírgula só vira ponto quando vem um dígito depois ("15," fica assim); com letra a mudança inteira é recusada
      onChange={(e) => { if (/[^\d.,-]/.test(e.target.value)) return; const s = e.target.value.replace(/,(?=\d)/g, "."); setT(s); onChange(parse(s)); }}
      className="block h-8 w-[120px] rounded-[8px] border border-input bg-input/30 px-3 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
    />
  );
}

// cores das variáveis no Nome (fundo 9%, borda 21%), como as pílulas da referência
const AZUL = "border-[#3b82f6]/21 bg-[#3b82f6]/9 text-[#3b82f6]";
const ROXO = "border-[#a855f7]/21 bg-[#a855f7]/9 text-[#a855f7]";
const VERDE = "border-[#10b981]/21 bg-[#10b981]/9 text-[#10b981]";
const CIANO = "border-[#06b6d4]/21 bg-[#06b6d4]/9 text-[#06b6d4]";
const AMBAR = "border-[#fbbf24]/21 bg-[#fbbf24]/9 text-[#fbbf24]";
const CINZA = "border-border bg-muted text-foreground";
// rótulo das variáveis que o Nome pode ter (a Nomenclatura insere todas); o "{{" sugere só as 8 primeiras, com os textos da referência
const VARS: [token: string, rotulo: string, texto: string, cor: string][] = [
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
const SUGESTOES = VARS.slice(0, 8);
const TOKEN = /(\{\w+(?::[^{}]*)?\})/;
// rótulo da tabela; data com o formato; personalizada pelo nome; o resto aparece cru
function pilulaDe(t: string): [rotulo: string, cor: string] {
  const v = VARS.find((s) => s[0] === t);
  if (v) return [v[1], v[3]];
  const m = /^\{(data|hoje|x):(.*)\}$/.exec(t);
  if (!m) return [t, CINZA];
  return m[1] === "x" ? [m[2], CINZA] : [`${m[1] === "data" ? "Data" : "Data atual"} (${m[2]})`, AMBAR];
}

const XIS = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
// pílula da referência (26px: 12/600, 4×12, "×" de 16px só no hover); montada à mão porque o editor é contenteditable (o React não mexe nos filhos dele)
function pilula(t: string) {
  const [rotulo, cor] = pilulaDe(t);
  const s = document.createElement("span");
  s.contentEditable = "false";
  s.dataset.token = t;
  s.className = cn("group inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold leading-none", cor);
  const x = document.createElement("button");
  x.type = "button";
  x.tabIndex = -1;
  x.title = "Remover variavel";
  x.dataset.remover = "";
  x.className = "cursor-pointer opacity-0 transition-opacity duration-150 group-hover:opacity-100";
  x.innerHTML = XIS;
  s.append(rotulo, x);
  return s;
}
// texto do editor: cada pílula vale a variável inteira (espaço fixo vira espaço comum)
const ler = (n: Node): string => (n.nodeType === Node.TEXT_NODE ? (n as Text).data.replace(/ /g, " ") : ((n as HTMLElement).dataset?.token ?? [...n.childNodes].map(ler).join("")));
// redesenha o editor: texto solto e uma pílula por variável (só leitura = texto puro)
function desenhar(el: HTMLElement, v: string, pilulas: boolean) {
  el.replaceChildren(...(pilulas ? v.split(TOKEN) : [v]).flatMap((p, i): Node[] => (i % 2 ? [pilula(p)] : p ? [document.createTextNode(p)] : [])));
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

// Nome da Campanha (e do Conjunto): editor de uma linha (contenteditable) em que cada variável vira pílula com rótulo e "×", como na referência; "{{" abre as sugestões no cursor
export function NomeCampo({ value, onChange, readOnly = false, id = "nome-campanha", placeholder = "Digite o nome da campanha...", label }: { value: string; onChange: (v: string) => void; readOnly?: boolean; id?: string; placeholder?: string; label?: string }) {
  const [ac, setAc] = useState<{ from: number; to: number; items: typeof SUGESTOES; x: number; y: number } | null>(null);
  const caixaRef = useRef<HTMLDivElement>(null);
  const ed = useRef<HTMLDivElement>(null);
  const visto = useRef<string | null>(null); // o que o editor mostra ("1" na frente = só leitura): o valor que volta igual não redesenha e o cursor fica onde está
  useLayoutEffect(() => {
    const k = `${readOnly ? 1 : 0}${value}`;
    if (ed.current && visto.current !== k) { visto.current = k; desenhar(ed.current, value, !readOnly); }
  }, [value, readOnly]);
  const mudou = (v: string) => { visto.current = `0${v}`; onChange(v); };
  const pick = (i: number) => {
    const el = ed.current;
    if (!ac || !el) return;
    const t = ac.items[i][0], atual = ler(el);
    const v = atual.slice(0, ac.from) + t + atual.slice(ac.to);
    desenhar(el, v, true);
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
      desenhar(el, v, true);
      if (pos !== null) colocar(el, pos);
    }
    mudou(v);
    const m = pos === null ? null : /\{\{([^{}\s]*)$/.exec(v.slice(0, pos));
    const q = semAcento(m?.[1] ?? "");
    const items = m ? SUGESTOES.filter((s) => semAcento(`${s[0]} ${s[1]} ${s[2]}`).includes(q)) : [];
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
    <div ref={caixaRef} className={cn("relative min-w-0 grow basis-48 rounded-[8px] border border-input bg-background font-[ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] text-[13px] leading-[1.6] ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2", readOnly && "text-muted-foreground opacity-60")}>
      <div
        ref={ed} id={id} role="textbox" aria-label={label} aria-labelledby={label ? undefined : "rotulo-nome"} aria-readonly={readOnly || undefined} aria-placeholder={placeholder} data-placeholder={placeholder}
        contentEditable={readOnly ? false : "plaintext-only"} spellCheck={false}
        onInput={(e) => { if (!(e.nativeEvent as InputEvent).isComposing) sync(); }}
        onCompositionEnd={sync}
        onKeyDown={(e) => {
          if (!ac) { if (e.key === "Enter") e.preventDefault(); } // nome em uma linha só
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
        // dica no ::before com entrelinha 1: vazio, o campo continua com 38,8px
        className="whitespace-pre-wrap break-words p-2 outline-none selection:bg-primary/30 empty:before:pointer-events-none empty:before:font-mono empty:before:text-sm empty:before:leading-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
      />
      {ac && (
        // a ficha encolhe e quebra em 2 linhas quando a descrição é longa, como na referência
        <ul ref={lista} role="listbox" aria-label="Sugestões de variáveis" onMouseDown={(e) => e.preventDefault()} style={{ left: ac.x, top: ac.y }} className="absolute z-10 max-h-[194px] w-64 overflow-y-auto rounded-[8px] border border-border [scrollbar-width:thin] bg-card p-1 font-sans shadow-lg">
          {ac.items.map(([t, l, d, c], i) => (
            <li key={t} role="option" aria-selected={i === ativo} onMouseMove={() => setAtivo(i)} onClick={() => pick(i)} className={cn("flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 transition-colors", i === ativo && "bg-accent")}>
              <span className={cn("inline-flex items-center rounded-[4px] px-1.5 py-0.5 text-[10px] font-semibold leading-none", c)}>{l}</span>
              <span className="truncate text-xs text-muted-foreground">{d}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
