"use client";
import { Eye, Megaphone, MousePointerClick, Search, ShoppingCart, UserPlus, Wand2, Layers, Coins } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { groupsOf } from "@/lib/bulk/plan";
import { MAX_ADS_PER_JOB } from "@/lib/bulk/schema";
import { renderName } from "@/lib/naming";
import { BID_LABELS, bidOptions, coerceBid, structureSummary } from "@/lib/bulk/wizard";
import type { Draft, StepProps } from "../types";
import { field, Field, num, OptionCard, Section, Segmented } from "./ui";

const OBJETIVOS = [
  ["OUTCOME_SALES", "Vendas", "Leve pessoas a comprar no seu site.", ShoppingCart],
  ["OUTCOME_TRAFFIC", "Tráfego", "Envie visitantes para uma página.", MousePointerClick],
  ["OUTCOME_AWARENESS", "Reconhecimento", "Mostre a marca para o maior número de pessoas.", Megaphone],
  ["OUTCOME_LEADS", "Cadastros", "Colete contatos de pessoas interessadas.", UserPlus],
] as const;
const NIVEIS = [["AD", "Anúncio (todos os criativos no mesmo conjunto)"], ["ADSET", "Conjunto (um conjunto por criativo)"], ["CAMPAIGN", "Campanha (uma campanha por criativo)"], ["GROUPS", "Grupos (um conjunto por grupo)"]] as const;
const PRESET_KEYS = ["objective", "conversionEvent", "budget", "bidStrategy", "bidAmount", "roasGoal", "creativeLevel", "campaignCount", "campaignsPerCreative", "adSetsPerCampaign", "adsPerCreative", "schedule"] as const;

export function Campanha({ cfg, set, ui, lk }: StepProps) {
  const [filtro, setFiltro] = useState("");
  const accounts = cfg.accounts ?? [];
  const chosen = new Set(accounts.map((a) => a.adAccountId));
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const nivel = cfg.creativeLevel ?? "AD";
  const objective = cfg.objective ?? "OUTCOME_SALES";
  const bid = coerceBid(objective, cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP");
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  const lista = lk.accounts.filter((a) => a.name.toLowerCase().includes(filtro.toLowerCase()));
  const currencies = [...new Set(accounts.map((a) => lk.accounts.find((x) => x.id === a.adAccountId)?.currency).filter(Boolean))];
  const resumo = structureSummary(cfg, nivel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined);
  const namingPresets = lk.presets.filter((p) => p.kind === "naming");
  const [nIdx, setNIdx] = useState(0);
  const [hoje] = useState(() => new Date());

  // página/Instagram/pixel padrão da conta (o usuário ajusta no passo Conjuntos)
  const mk = (id: string) => {
    const a = lk.accounts.find((x) => x.id === id)!;
    const page = lk.pages.find((p) => p.connectionId === a.connectionId);
    const px = lk.pixels.find((p) => p.adAccountId === id);
    return { adAccountId: id, pageId: page?.fbPageId ?? "", ...(page?.igId ? { instagramId: page.igId } : {}), ...(px ? { pixelId: px.fbPixelId } : {}) };
  };
  const toggle = (id: string) => set({ accounts: chosen.has(id) ? accounts.filter((a) => a.adAccountId !== id) : [...accounts, mk(id)] });
  const todas = () => set({ accounts: [...accounts, ...lista.filter((a) => !a.block && !chosen.has(a.id)).slice(0, 100 - accounts.length).map((a) => mk(a.id))] });
  const aplicarCampanha = (id: string) => {
    const d = lk.presets.find((p) => p.id === id)?.data ?? {};
    const patch: Record<string, unknown> = {};
    for (const k of PRESET_KEYS) if (k in d) patch[k] = d[k];
    if (patch.objective || patch.bidStrategy) patch.bidStrategy = coerceBid((patch.objective ?? objective) as typeof objective, (patch.bidStrategy ?? bid) as typeof bid);
    set(patch as Draft);
  };
  const setObjective = (o: typeof objective) => set({ objective: o, bidStrategy: coerceBid(o, bid) });
  // aplica o próximo preset de nomes (ou o padrão) e mostra o exemplo renderizado
  const gerar = () => {
    if (!namingPresets.length) return set({ naming: { campaign: "{objetivo} | {conta} | {n}", adset: "Conjunto {conjunto_n}", ad: "{criativo} | {anuncio_n}" } });
    set({ naming: namingPresets[nIdx % namingPresets.length].data as Draft["naming"] });
    setNIdx(nIdx + 1);
  };
  const conta0 = lk.accounts.find((a) => a.id === accounts[0]?.adAccountId)?.name ?? "Conta";
  const exemplo = renderName(naming.campaign, { conta: conta0, data: hoje, n: 1, campanha_n: 1, conjunto_n: 0, anuncio_n: 0, criativo: "Criativo", objetivo: OBJETIVOS.find((o) => o[0] === objective)![1], pais: "BR" }).name;
  const ativar = cfg.activateOnPublish ?? false;

  return (
    <div className="space-y-4">
      <Section title="Objetivo">
        <div role="radiogroup" aria-label="Objetivo" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {OBJETIVOS.map(([v, l, t, Icon]) => <OptionCard key={v} on={objective === v} onClick={() => setObjective(v)} icon={Icon} title={l} text={t} />)}
        </div>
        <Field label="Aplicar preset de campanha (opcional)">
          <select className={`${field} w-full sm:w-72`} value="" onChange={(e) => e.target.value && aplicarCampanha(e.target.value)}>
            <option value="">Escolher preset…</option>
            {lk.presets.filter((p) => p.kind === "campaign").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
      </Section>

      <Section title={`Contas de anúncio (${accounts.length}/100)`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-2 size-4 text-muted-foreground" />
            <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar contas" aria-label="Buscar contas" className={`${field} w-56 pl-8`} />
          </div>
          <Button type="button" size="sm" variant="outline" onClick={todas}>Selecionar disponíveis</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => set({ accounts: [] })}>Limpar</Button>
        </div>
        <ul className="grid max-h-72 gap-2 overflow-auto sm:grid-cols-2">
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
      </Section>

      <Section title="Orçamento e lance">
        <div role="radiogroup" aria-label="Tipo de orçamento" className="grid gap-3 sm:grid-cols-2">
          <OptionCard on={budget.mode === "CBO"} onClick={() => set({ budget: { ...budget, mode: "CBO" } })} icon={Coins} title="CBO · orçamento na campanha" text="A Meta distribui o valor entre os conjuntos." />
          <OptionCard on={budget.mode === "ABO"} onClick={() => set({ budget: { ...budget, mode: "ABO" } })} icon={Layers} title="ABO · orçamento no conjunto" text="Cada conjunto tem o seu próprio valor." />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Tipo de orçamento">
            <Segmented value={budget.type} onChange={(type) => set({ budget: { ...budget, type } })} options={[{ value: "daily", label: "Diário" }, { value: "lifetime", label: "Total", hint: "Exige data de término no passo Conjuntos" }]} />
          </Field>
          <Field label="Valor" hint={currencies.length ? `Na moeda de cada conta: ${currencies.join(", ")}` : "Na moeda de cada conta selecionada"}>
            <input type="number" min={0} step="0.01" className={`${field} w-40`} value={budget.amount || ""} onChange={(e) => set({ budget: { ...budget, amount: num(e.target.value) as number } })} />
          </Field>
        </div>
        {currencies.length > 1 && <p className="text-xs text-amber-500">Há contas em moedas diferentes ({currencies.join(", ")}): o mesmo número vale em cada moeda (ex.: 50 = R$ 50 e US$ 50), sem conversão.</p>}
        <div className="space-y-2">
          <span className="text-sm font-medium">Estratégia de lance</span>
          <div><Segmented value={bid} onChange={(v) => set({ bidStrategy: v })} options={bidOptions(objective).map((v) => ({ value: v, label: BID_LABELS[v].label, hint: BID_LABELS[v].hint }))} /></div>
          <p className="text-xs text-muted-foreground">{BID_LABELS[bid].hint}</p>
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
      </Section>

      <Section title="Estrutura do lote">
        <Field label="Nível do criativo">
          <select className={`${field} w-full sm:w-96`} value={nivel} onChange={(e) => set({ creativeLevel: e.target.value as Draft["creativeLevel"] })}>
            {NIVEIS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          {nivel === "CAMPAIGN"
            ? <Qtd label="Campanhas por criativo" v={cfg.campaignsPerCreative} on={(v) => set({ campaignsPerCreative: v })} />
            : <Qtd label="Campanhas por conta" v={cfg.campaignCount} on={(v) => set({ campaignCount: v })} />}
          <Qtd label="Conjuntos por campanha" v={cfg.adSetsPerCampaign} on={(v) => set({ adSetsPerCampaign: v })} />
          <Qtd label="Cópias de cada anúncio" v={cfg.adsPerCreative} on={(v) => set({ adsPerCreative: v })} />
        </div>
        <p className="rounded-lg bg-muted/30 px-3 py-2 text-sm" aria-live="polite">{resumo ? resumo.line : "Complete contas, criativos e quantidades para ver o resumo."} <span className="text-xs text-muted-foreground">(limite de {MAX_ADS_PER_JOB} anúncios)</span></p>
      </Section>

      <Section title="Nomes">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-64 flex-1">
            <Field label="Nome da campanha" hint={`Exemplo: ${exemplo}`}>
              <input className={`${field} w-full`} value={naming.campaign} onChange={(e) => set({ naming: { ...naming, campaign: e.target.value } })} />
            </Field>
          </div>
          <Button type="button" variant="outline" onClick={gerar}><Wand2 /> Gerar</Button>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Nomes de conjunto e anúncio</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {([["adset", "Conjunto"], ["ad", "Anúncio"]] as const).map(([k, l]) => (
              <Field key={k} label={l}><input className={`${field} w-full`} value={naming[k]} onChange={(e) => set({ naming: { ...naming, [k]: e.target.value } })} /></Field>
            ))}
          </div>
        </details>
        <p className="text-xs text-muted-foreground">Variáveis: {"{conta} {data} {n} {campanha_n} {conjunto_n} {anuncio_n} {criativo} {objetivo} {pais}"}</p>
      </Section>

      <Section title="Publicação">
        <Segmented value={ativar ? "on" : "off"} onChange={(v) => set({ activateOnPublish: v === "on" })} options={[{ value: "off", label: "Publicar pausadas" }, { value: "on", label: "Publicar ativas" }]} />
        <p className="flex items-center gap-2 text-xs text-muted-foreground"><Eye className="size-3.5" />{ativar ? "As campanhas começam a gastar assim que forem criadas; vamos pedir uma confirmação antes de publicar." : "Tudo é criado pausado na Meta; você ativa quando quiser."}</p>
      </Section>
    </div>
  );
}

const Qtd = ({ label, v, on }: { label: string; v?: number; on: (v: number) => void }) => (
  <Field label={label}><input type="number" min={1} className={`${field} w-full`} value={v ?? ""} onChange={(e) => on(num(e.target.value) as number)} /></Field>
);
