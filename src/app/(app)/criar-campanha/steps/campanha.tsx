"use client";
import { ChevronRight, Coins, Eye, Layers, Megaphone, MousePointerClick, RefreshCw, Search, ShoppingBag, ShoppingCart, UserPlus, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBudget, groupsOf } from "@/lib/bulk/plan";
import { MAX_ADS_PER_JOB, SPECIAL_CATEGORIES } from "@/lib/bulk/schema";
import { MAX_NAME_BYTES, renderName } from "@/lib/naming";
import { BID_LABELS, bidOptions, coerceBid, liveSummary, structureSummary } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import { listExistingCampaigns, sincronizarContas, type ExistingCampaign } from "../actions";
import type { Draft, StepProps } from "../types";
import { Eyebrow, field, Field, num, OptionCard, Segmented, Switch } from "./ui";

const OBJETIVOS = [
  ["OUTCOME_SALES", "Vendas", ShoppingCart],
  ["OUTCOME_TRAFFIC", "Tráfego", MousePointerClick],
  ["OUTCOME_AWARENESS", "Reconhecimento", Megaphone],
  ["OUTCOME_LEADS", "Cadastros", UserPlus],
] as const;
type Obj = (typeof OBJETIVOS)[number][0];
const NIVEIS = [["AD", "Anúncio (todos os criativos no mesmo conjunto)"], ["ADSET", "Conjunto (um conjunto por criativo)"], ["CAMPAIGN", "Campanha (uma campanha por criativo)"], ["GROUPS", "Grupos (um conjunto por grupo)"]] as const;
const CATEGORIAS: [string, string][] = [["", "Nenhuma"], ["FINANCIAL_PRODUCTS_SERVICES", "Produtos e serviços financeiros"], ["EMPLOYMENT", "Emprego"], ["HOUSING", "Moradia"], ["ISSUES_ELECTIONS_POLITICS", "Questões sociais, eleições ou política"], ["ONLINE_GAMBLING_AND_GAMING", "Jogos de azar online"]]
const PAISES = ["BR", "US", "PT", "AR", "MX", "CO", "CL", "ES"];
const bytes = (s: string) => new TextEncoder().encode(s).length;

export function Campanha({ cfg, set, setUI, ui, lk }: StepProps) {
  const router = useRouter();
  const [filtro, setFiltro] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const accounts = cfg.accounts ?? [];
  const chosen = new Set(accounts.map((a) => a.adAccountId));
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const nivel = cfg.creativeLevel ?? "AD";
  const objective: Obj = cfg.objective ?? "OUTCOME_SALES";
  const bid = coerceBid(objective, cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP");
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  const lista = lk.accounts.filter((a) => a.name.toLowerCase().includes(filtro.toLowerCase()));
  const currencies = [...new Set(accounts.map((a) => lk.accounts.find((x) => x.id === a.adAccountId)?.currency).filter((c): c is string => !!c))];
  const groups = nivel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined;
  const resumo = structureSummary(cfg, groups);
  const live = liveSummary(cfg, groups);
  const namingPresets = lk.presets.filter((p) => p.kind === "naming");
  const [nIdx, setNIdx] = useState(0);
  const [hoje] = useState(() => new Date());
  const ex = cfg.existingCampaign;
  const exOn = !!ex || !!ui.existingOn;
  const mode = ex?.budgetMode ?? budget.mode;
  const multi = accounts.length > 1;
  const objNome = OBJETIVOS.find((o) => o[0] === objective)![1];
  const ativar = cfg.activateOnPublish ?? false;
  const cats = cfg.specialAdCategories ?? [];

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
  const toggle = (id: string) => setAccounts(chosen.has(id) ? accounts.filter((a) => a.adAccountId !== id) : [...accounts, mk(id)]);
  const todas = () => setAccounts([...accounts, ...lista.filter((a) => !a.block && !chosen.has(a.id)).slice(0, 100 - accounts.length).map((a) => mk(a.id))]);
  const setObjective = (o: Obj) => set({ objective: o, bidStrategy: coerceBid(o, bid) });
  const gerar = () => {
    if (!namingPresets.length) return set({ naming: { campaign: "{objetivo} | {conta} | {n}", adset: "Conjunto {conjunto_n}", ad: "{criativo} | {anuncio_n}" } });
    set({ naming: namingPresets[nIdx % namingPresets.length].data as Draft["naming"] });
    setNIdx(nIdx + 1);
  };
  const conta0 = lk.accounts.find((a) => a.id === accounts[0]?.adAccountId)?.name ?? "Conta";
  const exemplo = renderName(naming.campaign, { conta: conta0, data: hoje, n: 1, campanha_n: 1, conjunto_n: 0, anuncio_n: 0, criativo: "Criativo", objetivo: objNome, pais: "BR" }).name;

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

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section className="space-y-6 rounded-xl border border-white/8 bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-medium">Configuração da campanha</h2>
          <ObjectivePicker value={objective} onChange={setObjective} disabled={!!ex} />
        </div>

        <div className="space-y-3">
          <Eyebrow>Identificação</Eyebrow>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Contas de anúncio ({accounts.length}/100)</span>
            <Button type="button" size="sm" variant="outline" disabled={syncing} onClick={() => void sincronizar()}><RefreshCw className={syncing ? "animate-spin" : ""} /> Sincronizar</Button>
          </div>
          {syncMsg && <p role={syncMsg.ok ? "status" : "alert"} className={`text-xs ${syncMsg.ok ? "text-muted-foreground" : "text-destructive"}`}>{syncMsg.text}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2 size-4 text-muted-foreground" />
              <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar contas" aria-label="Buscar contas" className={`${field} w-56 pl-8`} />
            </div>
            <Button type="button" size="sm" variant="outline" onClick={todas}>Selecionar disponíveis</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAccounts([])}>Limpar</Button>
          </div>
          <ul className="grid max-h-60 gap-2 overflow-auto sm:grid-cols-2">
            {lista.map((a) => (
              <li key={a.id}>
                <label className={`flex items-start gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm ${a.block ? "opacity-50" : chosen.has(a.id) ? "border-primary bg-primary/10" : "cursor-pointer hover:bg-muted/40"}`}>
                  <input type="checkbox" className="mt-1" disabled={!!a.block || (!chosen.has(a.id) && accounts.length >= 100)} checked={chosen.has(a.id)} onChange={() => toggle(a.id)} />
                  <span className="min-w-0">
                    <span className="block truncate">{a.name}</span>
                    <span className="block text-xs text-muted-foreground">{a.block ?? a.currency ?? ""}</span>
                  </span>
                </label>
              </li>
            ))}
            {lista.length === 0 && <li className="text-sm text-muted-foreground">Nenhuma conta encontrada.</li>}
          </ul>

          <div className="space-y-3 rounded-lg border border-white/10 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="text-sm font-medium">Adicionar a uma campanha existente</span>
                <p className="text-xs text-muted-foreground">{multi ? "Disponível só com uma conta de anúncio selecionada." : !accounts.length ? "Selecione uma conta para escolher a campanha." : "Cria só os conjuntos e anúncios, dentro de uma campanha que já existe na Meta."}</p>
              </div>
              <Switch on={exOn} onChange={toggleExisting} label="Adicionar a uma campanha existente" disabled={multi || !accounts.length} />
            </div>
            {exOn && accounts.length === 1 && (
              <ExistingPicker key={accounts[0].adAccountId} accountId={accounts[0].adAccountId} chosen={ex?.id}
                onPick={(c) => {
                  const o = OBJETIVOS.find((x) => x[0] === c.objective)?.[0];
                  if (!o) return;
                  set({ existingCampaign: { id: c.id, name: c.name, budgetMode: c.budgetMode, bidStrategy: c.budgetMode === "CBO" ? c.bidStrategy : undefined, lifetime: c.lifetime }, objective: o, bidStrategy: coerceBid(o, c.budgetMode === "CBO" && c.bidStrategy && bidOptions(o).includes(c.bidStrategy as typeof bid) ? (c.bidStrategy as typeof bid) : bid), budget: { ...budget, mode: c.budgetMode } });
                }} />
            )}
          </div>
        </div>

        {!ex && (
          <div className="space-y-3">
            <Eyebrow>Nome da campanha</Eyebrow>
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Nome da campanha" className={`${field} min-w-64 flex-1`} value={naming.campaign} onChange={(e) => set({ naming: { ...naming, campaign: e.target.value } })} />
              <Button type="button" variant="outline" onClick={gerar}><Wand2 /> Gerar</Button>
              <span className={cn("text-xs tabular-nums", bytes(exemplo) >= MAX_NAME_BYTES ? "text-amber-500" : "text-muted-foreground")}>{bytes(exemplo)}/{MAX_NAME_BYTES}</span>
            </div>
            <p className="flex flex-wrap items-center gap-1 text-xs" aria-label="Variáveis do nome">
              {naming.campaign.split(/(\{\w+\})/).map((p, i) => (/^\{\w+\}$/.test(p) ? <code key={i} className="rounded bg-primary/15 px-1.5 py-0.5 text-primary">{p.slice(1, -1)}</code> : p ? <span key={i} className="text-muted-foreground">{p}</span> : null))}
            </p>
            <p className="text-xs text-muted-foreground">Prévia: <span className="text-foreground">{exemplo}</span></p>
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Nomes de conjunto e anúncio</summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {([["adset", "Conjunto"], ["ad", "Anúncio"]] as const).map(([k, l]) => (
                  <Field key={k} label={l}><input className={`${field} w-full`} value={naming[k]} onChange={(e) => set({ naming: { ...naming, [k]: e.target.value } })} /></Field>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Variáveis: {"{conta} {data} {n} {campanha_n} {conjunto_n} {anuncio_n} {criativo} {objetivo} {pais}"}</p>
            </details>
          </div>
        )}

        <div className="space-y-3">
          <Eyebrow>Tipo de campanha</Eyebrow>
          <div role="radiogroup" aria-label="Tipo de campanha" className="grid gap-3 sm:grid-cols-3">
            <OptionCard on={mode === "CBO"} disabled={!!ex} onClick={() => set({ budget: { ...budget, mode: "CBO" } })} icon={Coins} title="CBO" text="Orçamento na campanha" />
            <OptionCard on={mode === "ABO"} disabled={!!ex} onClick={() => set({ budget: { ...budget, mode: "ABO" } })} icon={Layers} title="ABO" text="Orçamento no conjunto" />
            <OptionCard on={false} disabled onClick={() => {}} icon={ShoppingBag} title="Catálogo" text="Em breve" />
          </div>
          {ex && <p className="text-xs text-muted-foreground">Tipo definido pela campanha existente ({ex.budgetMode}).</p>}
          {ex?.budgetMode !== "CBO" && (
            <>
              <div className="flex flex-wrap items-end gap-4">
                {!ex && (
                  <Field label="Tipo de orçamento">
                    <Segmented value={budget.type} onChange={(type) => set({ budget: { ...budget, type } })} options={[{ value: "daily", label: "Diário" }, { value: "lifetime", label: "Total", hint: "Exige data de término no passo Conjuntos" }]} />
                  </Field>
                )}
                <Field label={ex ? "Orçamento de cada conjunto" : "Valor"} hint={currencies.length ? `Na moeda de cada conta: ${currencies.join(", ")}` : "Na moeda de cada conta selecionada"}>
                  <input type="number" min={0} step="0.01" className={`${field} w-40`} value={budget.amount || ""} onChange={(e) => set({ budget: { ...budget, amount: num(e.target.value) as number } })} />
                </Field>
              </div>
              {currencies.length > 1 && <p className="text-xs text-amber-500">Há contas em moedas diferentes ({currencies.join(", ")}): o mesmo número vale em cada moeda (ex.: 50 = R$ 50 e US$ 50), sem conversão.</p>}
            </>
          )}
        </div>

        <div className="space-y-3">
          <Eyebrow>Estrutura do lote</Eyebrow>
          <Field label="Nível do criativo">
            <select className={`${field} w-full sm:w-96`} value={nivel} onChange={(e) => set({ creativeLevel: e.target.value as Draft["creativeLevel"] })}>
              {NIVEIS.filter(([v]) => !(ex && v === "CAMPAIGN")).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            {ex ? null : nivel === "CAMPAIGN"
              ? <Qtd label="Campanhas por criativo" v={cfg.campaignsPerCreative} on={(v) => set({ campaignsPerCreative: v })} />
              : <Qtd label="Campanhas por conta" v={cfg.campaignCount} on={(v) => set({ campaignCount: v })} />}
            <Qtd label="Conjuntos por campanha" v={cfg.adSetsPerCampaign} on={(v) => set({ adSetsPerCampaign: v })} />
            <Qtd label="Cópias de cada anúncio" v={cfg.adsPerCreative} on={(v) => set({ adsPerCreative: v })} />
          </div>
          <p className="rounded-lg bg-muted/30 px-3 py-2 text-sm" aria-live="polite">{resumo ? resumo.line : "Complete contas, criativos e quantidades para ver o resumo."} <span className="text-xs text-muted-foreground">(limite de {MAX_ADS_PER_JOB} anúncios)</span></p>
        </div>

        <div className="space-y-3">
          <Eyebrow>Estratégia de lance</Eyebrow>
          <div role="radiogroup" aria-label="Estratégia de lance" className="grid gap-3 sm:grid-cols-2">
            {bidOptions(objective).map((v) => <OptionCard key={v} on={bid === v} disabled={!!ex?.bidStrategy && ex.bidStrategy !== v} onClick={() => set({ bidStrategy: v })} title={BID_LABELS[v].label} text={BID_LABELS[v].hint} />)}
          </div>
          {(bid === "COST_CAP" || bid === "LOWEST_COST_WITH_BID_CAP") && (
            <Field label={bid === "COST_CAP" ? "Custo-alvo por resultado" : "Valor do lance máximo"}>
              <input type="number" min={0} step="0.01" className={`${field} w-40`} value={cfg.bidAmount ?? ""} onChange={(e) => set({ bidAmount: num(e.target.value) })} />
            </Field>
          )}
          {bid === "LOWEST_COST_WITH_MIN_ROAS" && (
            <Field label="ROAS mínimo">
              <input type="number" min={0} step="0.01" className={`${field} w-40`} value={cfg.roasGoal ?? ""} onChange={(e) => set({ roasGoal: num(e.target.value) })} />
            </Field>
          )}
        </div>

        {!ex && (
          <div className="space-y-3">
            <Eyebrow>Categoria especial</Eyebrow>
            <select aria-label="Categoria especial" className={`${field} w-full`} value={cats[0] ?? ""} onChange={(e) => (SPECIAL_CATEGORIES as readonly string[]).includes(e.target.value) ? set({ specialAdCategories: [e.target.value as (typeof SPECIAL_CATEGORIES)[number]], specialAdCategoryCountry: cfg.specialAdCategoryCountry?.length ? cfg.specialAdCategoryCountry : ["BR"] }) : set({ specialAdCategories: [], specialAdCategoryCountry: undefined })}>
              {CATEGORIAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {cats.length > 0 && (
              <div role="group" aria-label="Países da categoria especial" className="flex flex-wrap gap-2">
                {PAISES.map((p) => {
                  const on = cfg.specialAdCategoryCountry?.includes(p) ?? false;
                  return <button key={p} type="button" aria-pressed={on} onClick={() => set({ specialAdCategoryCountry: on ? (cfg.specialAdCategoryCountry ?? []).filter((x) => x !== p) : [...(cfg.specialAdCategoryCountry ?? []), p] })} className={cn("rounded-lg border px-2.5 py-1 text-xs", on ? "border-primary bg-primary/10 text-primary" : "border-white/10 text-muted-foreground")}>{p}</button>;
                })}
              </div>
            )}
          </div>
        )}

        <div className={cn("flex items-center justify-between gap-3 rounded-xl border px-4 py-3", ativar ? "border-destructive/50 bg-destructive/10" : "border-amber-500/40 bg-amber-500/10")}>
          <div>
            <span className="text-sm font-medium">{ativar ? "Publicar ativas" : "Publicar pausadas"}</span>
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Eye className="size-3.5" />{ativar ? "As campanhas começam a gastar assim que forem criadas; vamos pedir uma confirmação antes de publicar." : "Tudo é criado pausado na Meta; você ativa quando quiser."}</p>
          </div>
          <Switch on={ativar} onChange={(v) => set({ activateOnPublish: v })} label="Publicar ativas" />
        </div>
      </section>

      <aside aria-label="Resumo" className="space-y-3 rounded-xl border border-white/8 bg-card p-4 lg:sticky lg:top-4">
        <h2 className="font-medium">Resumo</h2>
        {live ? (
          <dl className="space-y-1.5 text-sm">
            <Row k="Conjuntos" v={live.adsets} />
            <Row k="Anúncios por conjunto" v={+live.adsPerAdset.toFixed(1)} />
            <Row k="Anúncios" v={live.ads} />
            <div className="my-2 border-t border-white/10" />
            <Row k="Total de campanhas" v={live.totalCampaigns} strong />
            <Row k="Total de anúncios" v={live.totalAds} strong />
            <div className="my-2 border-t border-white/10" />
            <dt className="text-xs text-muted-foreground">Orçamento por campanha</dt>
            {live.perCampaign === null
              ? <dd className="text-muted-foreground">Definido na campanha existente</dd>
              : currencies.length
                ? currencies.map((c) => <dd key={c} className="flex justify-between tabular-nums"><span className="text-muted-foreground">{c}</span><span>{formatBudget(live.perCampaign!, c)}</span></dd>)
                : <dd className="text-muted-foreground">Selecione uma conta</dd>}
          </dl>
        ) : <p className="text-sm text-muted-foreground">Complete contas, criativos e quantidades para ver o resumo.</p>}
      </aside>
    </div>
  );
}

const Row = ({ k, v, strong }: { k: string; v: number; strong?: boolean }) => (
  <div className="flex justify-between"><dt className="text-muted-foreground">{k}</dt><dd className={cn("tabular-nums", strong && "font-semibold text-primary")}>{v}</dd></div>
);

const Qtd = ({ label, v, on }: { label: string; v?: number; on: (v: number) => void }) => (
  <Field label={label}><input type="number" min={1} className={`${field} w-full`} value={v ?? ""} onChange={(e) => on(num(e.target.value) as number)} /></Field>
);

// objetivo compacto no canto do cartão: "Vendas ›"
function ObjectivePicker({ value, onChange, disabled }: { value: Obj; onChange: (v: Obj) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [, label, Cur] = OBJETIVOS.find((o) => o[0] === value)!;
  return (
    <div className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} disabled={disabled} title={disabled ? "Definido pela campanha existente" : "Objetivo"} onClick={() => setOpen(!open)} className="flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-background px-2.5 text-sm hover:bg-muted/40 disabled:opacity-60">
        <Cur className="size-4 text-primary" /> {label} <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} />
      </button>
      {open && (
        <ul role="listbox" aria-label="Objetivo" className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-lg border border-white/10 bg-popover p-1 shadow-lg">
          {OBJETIVOS.map(([v, l, Icon]) => (
            <li key={v} role="option" aria-selected={v === value}>
              <button type="button" onClick={() => { onChange(v); setOpen(false); }} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60", v === value && "bg-primary/10 text-primary")}><Icon className="size-4" />{l}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// lista pesquisável das campanhas da conta, carregada no servidor (o token não sai de lá)
function ExistingPicker({ accountId, chosen, onPick }: { accountId: string; chosen?: string; onPick: (c: ExistingCampaign) => void }) {
  const [list, setList] = useState<ExistingCampaign[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    let vivo = true;
    void listExistingCampaigns(accountId).then((r) => { if (!vivo) return; if (r.ok) setList(r.campaigns); else setErr(r.error); });
    return () => { vivo = false; };
  }, [accountId]);
  if (err) return <p role="alert" className="text-xs text-destructive">{err}</p>;
  if (!list) return <p className="text-xs text-muted-foreground">Carregando campanhas…</p>;
  const shown = list.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) || c.id.includes(q));
  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar campanha por nome ou ID" aria-label="Buscar campanha" className={`${field} w-full`} />
      <ul role="radiogroup" aria-label="Campanhas existentes" className="max-h-52 divide-y divide-white/10 overflow-auto rounded-lg border border-white/10 text-sm">
        {shown.map((c) => {
          const ok = OBJETIVOS.some((o) => o[0] === c.objective);
          return (
            <li key={c.id}>
              <button type="button" role="radio" aria-checked={chosen === c.id} disabled={!ok} onClick={() => onPick(c)} className={cn("flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted/40 disabled:opacity-50", chosen === c.id && "bg-primary/10")}>
                <span className="min-w-0 truncate">{c.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{ok ? `${c.budgetMode} · ${c.status === "ACTIVE" ? "ativa" : "pausada"}` : "objetivo não suportado"}</span>
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-3 py-2 text-muted-foreground">Nenhuma campanha encontrada.</li>}
      </ul>
    </div>
  );
}
