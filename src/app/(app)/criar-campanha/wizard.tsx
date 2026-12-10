"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { Dica } from "@/components/dica";
import { IconArrowLeft, IconArrowRight, IconCheck, IconDeviceFloppy } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { buildTargeting, groupsOf } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { agoraEm, coerceBid, createLabel, stepIssues, structureSummary } from "@/lib/bulk/wizard";
import { filterActivePoolPages, findBlacklistedDraftPages } from "@/lib/paginas-pools";
import { cn } from "@/lib/utils";
import { previewJob, publishJob, saveDraft, verificarTokens, type Preview } from "./actions";
import { Stepper } from "./stepper";
import { Anuncios } from "./steps/anuncios";
import { Campanha } from "./steps/campanha";
import { Conjuntos } from "./steps/conjuntos";
import { Criativos, FILTROS_PADRAO, type FiltrosCriativos } from "./steps/criativos";
import { CriativosSelecionados, Painel } from "./steps/painel";
import { PresetMenu } from "./steps/preset-menu";
import { Resumo } from "./steps/resumo";
import { Switch } from "./steps/ui";
import type { Draft, Lookups, UI } from "./types";

const SEM_CRIATIVO = "Selecione pelo menos um criativo na etapa de Criativos. Só o modo Catálogo dispensa criativos.";
// formulário guardado no navegador enquanto não há rascunho no servidor (F5 devolve os dados; o passo volta ao 1)
const LOCAL = "adsforge:criar-campanha";

const PRESET_KEYS = ["objective", "conversionEvent", "budget", "bidStrategy", "bidAmount", "roasGoal", "creativeLevel", "campaignCount", "campaignsPerCreative", "adSetsPerCampaign", "adsPerCreative", "schedule"] as const;

const DEFAULTS: Draft = {
  objective: "OUTCOME_SALES",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  performanceGoal: "CONVERSIONS",
  attribution: { click: 1, view: 1, engagedView: 0 },
  creativeLevel: "AD",
  campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  // nomes começam vazios, como na referência (o passo 2 pede o da campanha); conjunto vazio = "[criativo]_CJ01" e anúncio vazio = nome do criativo (expand.ts)
  naming: { campaign: "", adset: "", ad: "" },
  texts: { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" },
  urlTags: "utm_source=FB&utm_campaign={{campaign.id}}&utm_medium={{adset.id}}&utm_content={{ad.id}}&utm_term={{placement}}",
  creatives: [], accounts: [],
};

// estratégia de lance inválida para o objetivo (rascunho/preset antigo) volta a "Mais resultados"; textos sem espaços nas pontas
const normalize = (c: Draft): Draft => ({
  ...c,
  ...(c.existingCampaign && (c.accounts?.length !== 1 || c.creativeLevel === "CAMPAIGN") ? { existingCampaign: undefined } : {}),
  // meta x lance: ROAS mínimo => valor; teto de custo/lance => conversões
  ...(c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && c.objective === "OUTCOME_SALES" ? { performanceGoal: "VALUE" as const } : {}),
  ...(c.performanceGoal === "VALUE" && (c.bidStrategy === "COST_CAP" || c.bidStrategy === "LOWEST_COST_WITH_BID_CAP") ? { performanceGoal: "CONVERSIONS" as const } : {}),
  ...(c.performanceGoal === "VALUE" && (c.objective !== "OUTCOME_SALES" || c.catalog) ? { performanceGoal: "CONVERSIONS" as const } : {}),
  // catálogo só existe em Vendas, sem campanha existente
  ...(c.catalog && (c.objective !== "OUTCOME_SALES" || c.existingCampaign) ? { catalog: undefined } : {}),
  // horários de veiculação só existem com orçamento total + término
  ...(c.schedule?.hours && (c.budget?.type !== "lifetime" || !c.schedule.end) ? { schedule: { ...c.schedule, hours: undefined } } : {}),
  // beneficiário/pagador (DSA) só existem com segmentação na UE; fora dela o cartão some e um valor incompleto travaria o schema
  ...(c.dsa && !targetsEU(c.targeting) ? { dsa: undefined } : {}),
  ...(c.objective && c.bidStrategy ? { bidStrategy: coerceBid(c.objective, c.bidStrategy) } : {}),
  ...(c.texts ? { texts: { ...c.texts, primaryTexts: c.texts.primaryTexts.map((s) => s.trim()), headlines: c.texts.headlines.map((s) => s.trim()), descriptions: c.texts.descriptions.map((s) => s.trim()) } } : {}),
});

type WizardProps = { lk: Lookups; jobId?: string; initial: Draft; initialUI: UI };

// cacheComponents guarda a tela anterior escondida (Activity): sem a chave, "Reutilizar configuração" e "Continuar editando"
// reabriam o assistente velho (outro rascunho no estado, revisão aberta). O bfcacheId muda a cada push vindo de outra tela e
// fica igual quando o salvar só troca o ?rascunho= e no voltar/avançar do navegador
export function Wizard(p: WizardProps) {
  const { bfcacheId } = useRouter();
  return <Assistente key={bfcacheId} {...p} />;
}

function Assistente({ lk, jobId: jobInicial, initial, initialUI }: WizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [presetId, setPresetId] = useState<string | null>(null);
  const [cfg, setCfg] = useState<Draft>(() => normalize({ ...DEFAULTS, targeting: buildTargeting(initialUI.tform), ...initial }));
  const [ui, setUi] = useState<UI>(() => ({ ...initialUI, semEquivalente: undefined })); // o aviso sai do rascunho na próxima gravação
  const [filtros, setF] = useState<FiltrosCriativos>(FILTROS_PADRAO);
  const [jobId, setJobId] = useState(jobInicial);
  const [isWarmupTest, setIsWarmupTest] = useState(() => Boolean((initial as { _isWarmupTest?: boolean })._isWarmupTest));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revisao, setRevisao] = useState(false); // janela de revisão antes de criar
  const [tentou, setTentou] = useState(false); // clicou em "Criar Campanha" com pendência: os campos mostram o erro
  const [pronto, setPronto] = useState(false); // já leu o formulário guardado no navegador
  const [now, setNow] = useState(() => Date.now());

  const set = (p: Draft) => { setCfg((c) => ({ ...c, ...p })); setPreview(null); };
  const setUI = (p: Partial<UI>) => { setUi((u) => ({ ...u, ...p })); setPreview(null); };
  const setFiltros = (p: Partial<FiltrosCriativos>) => setF((f) => ({ ...f, ...p }));
  // grupos derivados da seleção/ordem; só entram quando o nível é GROUPS; com campanha existente o nome fica vazio (o expand usa o dela)
  const buildConfig = (): Draft => normalize({ ...cfg, activateOnPublish: cfg.activateOnPublish ?? false, groups: cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined });
  const ativar = cfg.activateOnPublish ?? false;

  // preset de campanha: só copia os campos de campanha; lance volta a ser válido para o objetivo e o normalize acerta a meta
  // para o lance (ROAS mínimo => valor), senão o passo Campanha trava com uma meta que fica no passo seguinte
  const aplicarPreset = (id: string) => {
    const p = lk.presets.find((x) => x.id === id);
    const d = p?.data ?? {};
    const patch: Record<string, unknown> = {};
    for (const k of PRESET_KEYS) if (k in d) patch[k] = d[k];
    if (patch.objective || patch.bidStrategy) patch.bidStrategy = coerceBid((patch.objective ?? cfg.objective ?? "OUTCOME_SALES") as NonNullable<Draft["objective"]>, (patch.bidStrategy ?? cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP") as NonNullable<Draft["bidStrategy"]>);
    setCfg((c) => normalize({ ...c, ...patch } as Draft));
    setPreview(null);
    setPresetId(id);
    if (p) toast.success(`Preset "${p.name}" aplicado!`, { id: "preset-aplicado" }); // id: o efeito duplo do modo estrito (dev) não repete o aviso
  };

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);

  // sem rascunho no servidor, o formulário volta do navegador (seleção, vista e dados dos passos)
  useEffect(() => {
    // rascunho de "Reutilizar configuração" com outro perfil: avisa o que não tinha equivalente lá
    const sem = initialUI.semEquivalente;
    if (sem?.length) toast.warning("Itens sem equivalente no novo perfil", { id: "sem-equivalente", description: `${sem.join(", ")}. Selecione de novo no assistente.` });
    const conns = new Map(lk.accounts.map((x) => [x.id, x.connectionId]));
    const blHits = findBlacklistedDraftPages(initial.accounts ?? [], lk.blacklistedPages, conns);
    if (blHits.length) {
      toast.warning("Página em blacklist no rascunho", {
        id: "rascunho-blacklist",
        description: `${blHits.map((h) => h.name).join(", ")}. Substitua no passo Anúncios antes de publicar.`,
      });
    }
    if (!jobInicial) {
      let restaurado = false;
      let soCriativos = false; // "Criar campanha" da Biblioteca sem formulário guardado grava só {cfg:{creatives}}: ainda é campanha nova
      try {
        const s = JSON.parse(localStorage.getItem(LOCAL) ?? "null") as { cfg?: Draft; ui?: UI; view?: FiltrosCriativos["view"] } | null;
        soCriativos = !!s?.cfg && !s.ui && Object.keys(s.cfg).every((k) => k === "creatives");
        if (s?.cfg) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
          setCfg(normalize({ ...DEFAULTS, targeting: buildTargeting((s.ui ?? initialUI).tform), ...s.cfg }));
          if (s.ui) setUi(s.ui);
          if (s.view) setF((f) => ({ ...f, view: s.view! }));
          restaurado = true;
        }
      } catch { /* dado guardado inválido: começa do zero */ }
      // campanha nova: o preset padrão (o mais recente marcado como padrão) já vem aplicado, como na referência
      const padrao = restaurado && !soCriativos ? undefined : lk.presets.filter((p) => p.kind === "campaign" && p.data.isDefault === true).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (padrao) aplicarPreset(padrao.id);
    }
    setPronto(true);
    // só ao abrir a tela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (pronto && !jobId) localStorage.setItem(LOCAL, JSON.stringify({ cfg, ui, view: filtros.view }));
  }, [pronto, jobId, cfg, ui, filtros.view]);

  // como na referência: o navegador pergunta antes de recarregar ou fechar a aba; sair pelo menu e voltar reabre no passo 1
  useEffect(() => {
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", aviso);
    return () => { window.removeEventListener("beforeunload", aviso); setStep(0); setRevisao(false); }; // voltar pelo navegador não reabre a revisão
  }, []);

  // no último passo o resumo se calcula sozinho; qualquer edição zera `preview` e recalcula
  useEffect(() => {
    if (step !== 3 || preview) return;
    let vivo = true;
    const t = setTimeout(async () => {
      setPreviewBusy(true);
      const r = await previewJob(buildConfig());
      if (vivo) { setPreview(r); setPreviewBusy(false); }
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
    // buildConfig depende só de cfg/ui, já listados
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, preview, cfg, ui]);

  // publicar também grava o rascunho, mas sem o aviso "Rascunho salvo" nem a troca de URL (vai direto para a fila)
  async function salvar(publicando = false): Promise<string | null> {
    setBusy(true);
    try {
      const r = await saveDraft({ ...buildConfig(), _ui: ui, ...(isWarmupTest ? { _isWarmupTest: true } : {}) } as Draft, jobId, { isWarmupTest });
      if (!r.ok) { toast.error(r.error || "Erro ao salvar rascunho"); return null; }
      setJobId(r.id);
      localStorage.removeItem(LOCAL); // daqui em diante o rascunho do servidor é que vale
      if (publicando) return r.id;
      toast.success("Rascunho salvo", { description: "Você pode continuar editando a qualquer momento pela fila" });
      if (!jobId) router.replace(`/criar-campanha?rascunho=${r.id}`);
      return r.id;
    } catch {
      toast.error("Erro ao salvar rascunho");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function publicar() {
    if (busy) return;
    const id = await salvar(true);
    if (!id) return;
    setBusy(true);
    const r = await publishJob(id, ativar ? { activateOnPublish: true, confirmActivate: true, isWarmupTest } : { activateOnPublish: false, isWarmupTest });
    setBusy(false);
    // falhou: o rascunho fica gravado, então a URL passa a apontar para ele (F5 não perde o formulário)
    if (!r.ok) { if (!jobId) router.replace(`/criar-campanha?rascunho=${id}`); setRevisao(false); return setMsg(r.error); }
    if (r.avisos?.length) toast.warning("Limite de anúncios por página", { duration: 10000, description: r.avisos.slice(0, 3).join(" · ") + (r.avisos.length > 3 ? ` · e mais ${r.avisos.length - 3}` : "") });
    localStorage.removeItem(LOCAL);
    router.push(`/fila?job=${id}`);
  }

  const dadosPreset = () => {
    const c = buildConfig() as Record<string, unknown>;
    return Object.fromEntries(PRESET_KEYS.filter((k) => c[k] !== undefined).map((k) => [k, c[k]]));
  };

  const last = step === 3;
  const nCriativos = cfg.creatives?.length ?? 0;
  // hora atual no fuso de cada conta (início no passado / mínimo de 24 h)
  const agoras = (cfg.accounts ?? []).map((a) => agoraEm(now, cfg.schedule?.tz === "single" ? lk.fusoMembro : lk.accounts.find((x) => x.id === a.adAccountId)?.timezone));
  // como na referência, o passo 1 nunca trava: sem criativo quem fica apagado é o "Continuar" dos passos seguintes
  const basePendencias = step === 0 ? [] : !nCriativos && !cfg.catalog ? [SEM_CRIATIVO] : stepIssues(step, cfg, !!ui.existingOn && !cfg.existingCampaign, agoras);
  const extraPendencias: string[] = [];
  if (step === 3) {
    const conns = new Map(lk.accounts.map((x) => [x.id, x.connectionId]));
    if (findBlacklistedDraftPages(cfg.accounts ?? [], lk.blacklistedPages, conns).length > 0) {
      extraPendencias.push("Há página na blacklist selecionada; escolha outra página ou um pool.");
    }
    const poolVazio = (cfg.accounts ?? []).some((a) => {
      if (!a.pagePoolId) return false;
      const pl = lk.pagePools.find((x) => x.id === a.pagePoolId);
      const conn = conns.get(a.adAccountId);
      return !pl || filterActivePoolPages(pl.items, { connectionId: conn, requireCanAdvertise: true }).length === 0;
    });
    if (poolVazio) extraPendencias.push("Há um pool de páginas sem páginas ativas disponíveis nesta conexão.");
  }
  const pendencias = [...basePendencias, ...extraPendencias];
  // o plano recalculando não trava o "Criar Campanha" (a referência não muda o botão): a revisão espera por ele
  const issues = pendencias.length ? pendencias : last && preview && !preview.ok ? preview.errors : [];
  const issue = issues.length > 0;
  const props = { cfg, set, ui, setUI, lk };

  const go = (i: number) => { setStep(i); setVisited((v) => new Set(v).add(i)); };
  // stepper: só passos já visitados; para frente, a etapa atual precisa estar completa
  const irPara = (i: number) => {
    if (i === step || !visited.has(i)) return;
    if (i > step && issue) return void toast.warning("Complete a configuração desta etapa antes de avançar");
    go(i);
  };

  // única fonte dos handlers: a barra do topo e a do rodapé usam os mesmos botões (larguras da referência em `w`)
  // ícone com mr-2/ml-2 além do gap: 14px até o texto no topo (px-2.5) e 16px no rodapé (gap-2 px-3)
  const pad = (rodape?: boolean) => (rodape ? "gap-2 px-3" : "px-2.5");
  // no rodapé do celular (fixo, 358px úteis) o Salvar fica só com o ícone
  const btnSalvar = (w: string, rodape?: boolean) => <Button type="button" variant="outline" aria-label="Salvar rascunho" className={cn(w, pad(rodape))} disabled={busy} onClick={() => void salvar()}>{busy ? <Loader2 className={cn("mr-2 animate-spin", rodape && "max-md:mr-0")} /> : <IconDeviceFloppy className={cn("mr-2", rodape && "max-md:mr-0")} />}<span className={cn(rodape && "max-md:sr-only")}>Salvar rascunho</span></Button>;
  // como na referência, Voltar rola a área de conteúdo suavemente até o topo (Continuar não rola);
  // flushSync: a rolagem começa com o passo novo já na tela, sem o corte de altura interromper a animação
  const voltar = () => { flushSync(() => go(step - 1)); document.querySelector("main")?.parentElement?.scrollTo({ top: 0, behavior: "smooth" }); };
  const btnVoltar = (w: string, rodape?: boolean) => <Button type="button" variant="outline" className={cn(w, pad(rodape))} disabled={step === 0 || busy} onClick={voltar}><IconArrowLeft className="mr-2" />Voltar</Button>;
  // passos 1-3: com pendência o botão fica apagado (sem clique) e a dica branca embaixo lista o que falta.
  // último passo: continua clicável; o clique avisa, marca os campos e rola até o primeiro pendente
  const avancar = async () => {
    if (!last) {
      if (issue) return;
      // como na referência, sair do passo 1 pelo botão confere os tokens (o stepper vai direto); perfil vencido só avisa
      if (step === 0) {
        const id = toast.loading("Verificando tokens...");
        const r = await verificarTokens((cfg.accounts ?? []).map((a) => a.adAccountId)).catch(() => null);
        toast.dismiss(id);
        if (r && !r.ok) toast.error(r.error);
      }
      return go(step + 1);
    }
    if (issues.length) {
      setTentou(true);
      toast.warning("Complete a configuração desta etapa antes de criar as campanhas");
      requestAnimationFrame(() => document.querySelector("main [aria-invalid=\"true\"]")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    setRevisao(true);
  };
  // enquanto o plano recalcula, a contagem vem da estrutura local (o rótulo não pisca entre "Criar N Campanhas" e "Criar Campanha")
  const rotuloFinal = createLabel(preview?.ok ? preview.totals.campaigns : structureSummary(cfg, cfg.creativeLevel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined)?.campaigns);
  // sem a borda transparente do Button: 113/109 (avançar) e 151/157 (criar), como na referência
  const btnAvancar = (label: string, w: string, rodape?: boolean) => (
    <Dica side="bottom" sideOffset={10} className="max-w-[300px]" text={issues.length > 0 && <ul className="space-y-1 text-xs">{issues.map((t) => <li key={t}>{t}</li>)}</ul>}>
      {last ? (
        <Button type="button" disabled={busy} aria-disabled={issue || undefined} onClick={() => void avancar()}
          className={cn("border-0 bg-success text-[#06210f] hover:bg-success/90 aria-disabled:opacity-50 aria-disabled:hover:bg-success", w, pad(rodape))}>
          {busy ? <><Loader2 className="mr-2 animate-spin" />Criando...</> : <><IconCheck className="mr-2" />{rotuloFinal}</>}
        </Button>
      ) : (
        <Button type="button" disabled={busy || issue} focusableWhenDisabled={issue} onClick={() => void avancar()}
          className={cn("border-0 data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[disabled]:hover:bg-primary", w, pad(rodape))}>
          {label}<IconArrowRight className="ml-2" />
        </Button>
      )}
    </Dica>
  );

  return (
    // referência: o assistente vai até o fim da tela sem barra de rolagem; abaixo sobram 8px no passo 1 e 16px nos demais (o main tem 24)
    <div className={cn("flex flex-col", step === 0 ? "min-h-[calc(100svh-6rem)] lg:-mb-4" : "min-h-[calc(100svh-6.5rem)] lg:-mb-2")}>
      {/* referência: botões 8px abaixo da barra do topo no passo 1 e 16px nos demais (o main tem 24px); "Passo" em linha própria */}
      <div className={cn("mb-4 flex flex-col gap-1", step === 0 ? "-mt-2 lg:-mt-4" : "lg:-mt-2")}>
        {/* preset 12px antes do grupo Salvar/Voltar/Continuar, que tem 8px entre si */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <PresetMenu presets={lk.presets.filter((p) => p.kind === "campaign")} aplicado={presetId} onAplicar={aplicarPreset} onLimpar={() => setPresetId(null)} dados={dadosPreset} onSalvo={setPresetId} />
          {/* no celular estes botões ficam só no rodapé fixo */}
          <div className="flex items-center gap-1.5 max-md:hidden sm:gap-2">
            {btnSalvar("min-w-[152px]")}
            {btnVoltar("min-w-[90px]")}
            {btnAvancar("Continuar", "min-w-[113px]")}
          </div>
        </div>
        <p className="text-sm text-muted-foreground max-md:hidden">Passo {step + 1} de 4</p>
      </div>
      <div className="mb-5"><Stepper step={step} onGo={irPara} visited={visited} /></div>

      {/* coluna principal + coluna direita (340px até 1280, 380px depois; some abaixo de 1024, como na referência); a direita
          acompanha a altura da esquerda e a lista de criativos rola por dentro; troca de passo instantânea */}
      <div className="grid flex-1 content-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:content-normal xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-3">
          {/* abaixo de 1024px a coluna da direita some: o resumo vira um bloco recolhível acima do passo */}
          {step > 0 && (
            <details className="group rounded-xl border border-border bg-card lg:hidden">
              <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">Resumo do lote<span className="text-xs text-muted-foreground group-open:hidden">mostrar</span><span className="hidden text-xs text-muted-foreground group-open:inline">esconder</span></summary>
              <div className="border-t border-border p-3"><Painel cfg={cfg} ui={ui} lk={lk} /></div>
            </details>
          )}
          {step === 0 && <Criativos {...props} filtros={filtros} setFiltros={setFiltros} />}
          {step === 1 && <Campanha {...props} />}
          {step === 2 && <Conjuntos {...props} />}
          {step === 3 && <Anuncios {...props} tentou={tentou} />}
        </div>
        {(step > 0 || nCriativos > 0) && (
          <div className="relative hidden lg:block">
            <div className="flex flex-col gap-3 lg:absolute lg:inset-0 lg:overflow-hidden">
              {step > 0 && <Painel cfg={cfg} ui={ui} lk={lk} />}
              {nCriativos > 0 && <CriativosSelecionados cfg={cfg} lk={lk} onRemove={(id) => set({ creatives: (cfg.creatives ?? []).filter((x) => x !== id) })} />}
            </div>
          </div>
        )}
      </div>

      {msg && <p role="alert" className="mt-3 text-sm text-destructive">{msg}</p>}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 pb-[max(5.5rem,env(safe-area-inset-bottom))] max-md:sticky max-md:bottom-0 max-md:z-40 max-md:-mx-4 max-md:mt-4 max-md:-mb-[calc(5.5rem+env(safe-area-inset-bottom))] max-md:flex-nowrap max-md:bg-sidebar/95 max-md:px-4 max-md:pt-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-md:backdrop-blur">
        <div className="flex items-center gap-2">{btnSalvar("md:min-w-[158px]", true)}{btnVoltar("min-w-[96px]", true)}</div>
        {btnAvancar("Próximo", "min-w-[109px]", true)}
      </div>

      {/* revisão antes de criar (pausadas ou ativas): resumo completo, status e Voltar / Salvar rascunho / Criar (Ctrl+Enter) */}
      <Dialog.Root open={revisao} onOpenChange={(o) => { if (!busy) setRevisao(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (preview?.ok) void publicar(); } }}
            className="fixed left-1/2 top-1/2 z-50 flex h-[90vh] w-[min(1024px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[14px] border border-border bg-background p-0 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0"
          >
            <div className="px-6 pb-3 pt-5 pr-12">
              <Dialog.Title className="text-lg font-semibold leading-none">Revise antes de criar</Dialog.Title>
              <Dialog.Description className="mt-2 text-sm text-muted-foreground">Confira contas, estrutura, orçamento e nomes. Nada é publicado na Meta até você clicar em {rotuloFinal}.</Dialog.Description>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">
              <Resumo preview={preview} busy={previewBusy} cfg={cfg} config={buildConfig} onRefresh={() => setPreview(null)} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className={cn("flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm", ativar ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
                  <Switch on={ativar} tone="green" disabled={busy} label="Ativar ao publicar" onChange={(v) => set({ activateOnPublish: v })} />
                  {ativar ? "Ativa: as campanhas começam a gastar assim que forem criadas." : "Pausada: as campanhas são criadas sem gastar."}
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-muted/30 px-3 py-2 text-xs">
                  <input
                    type="checkbox"
                    checked={isWarmupTest}
                    disabled={busy}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setIsWarmupTest(on);
                      if (on && ativar) set({ activateOnPublish: false });
                    }}
                    className="accent-primary"
                  />
                  <span>Marcar como teste/aquecimento</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Dialog.Close disabled={busy} render={<Button type="button" variant="outline" />}>Voltar</Dialog.Close>
                <Button type="button" variant="outline" disabled={busy} onClick={() => void salvar()}><IconDeviceFloppy className="mr-2" />Salvar rascunho</Button>
                <Button type="button" disabled={busy || !preview?.ok} onClick={() => void publicar()} className="bg-success text-[#06210f] hover:bg-success/90">
                  {busy ? <><Loader2 className="mr-2 animate-spin" />{(preview?.ok ? preview.totals.campaigns : 1) > 1 ? "Criando Campanhas..." : "Criando..."}</> : <><IconCheck className="mr-2" />{rotuloFinal}</>}
                </Button>
              </div>
            </div>
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
