"use client";
import { useState } from "react";
import { MAX_ADS_PER_JOB } from "@/lib/bulk/schema";
import type { Draft, StepProps } from "../types";
import { field, Field, num, Section } from "./ui";

const OBJETIVOS = [["OUTCOME_SALES", "Vendas"], ["OUTCOME_TRAFFIC", "Tráfego"], ["OUTCOME_AWARENESS", "Reconhecimento"], ["OUTCOME_LEADS", "Cadastros"]] as const;
const LANCES = [["LOWEST_COST_WITHOUT_CAP", "Menor custo"], ["COST_CAP", "Meta de custo"], ["LOWEST_COST_WITH_BID_CAP", "Teto de lance"], ["LOWEST_COST_WITH_MIN_ROAS", "ROAS mínimo"]] as const;
const NIVEIS = [["AD", "Anúncio (todos os criativos no mesmo conjunto)"], ["ADSET", "Conjunto (um conjunto por criativo)"], ["CAMPAIGN", "Campanha (uma campanha por criativo)"], ["GROUPS", "Grupos (um conjunto por grupo)"]] as const;
const PRESET_KEYS = ["objective", "conversionEvent", "budget", "bidStrategy", "bidAmount", "roasGoal", "creativeLevel", "campaignCount", "campaignsPerCreative", "adSetsPerCampaign", "adsPerCreative", "schedule"] as const;

export function Campanha({ cfg, set, lk }: StepProps) {
  const [filtro, setFiltro] = useState("");
  const accounts = cfg.accounts ?? [];
  const chosen = new Set(accounts.map((a) => a.adAccountId));
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const nivel = cfg.creativeLevel ?? "AD";
  const bid = cfg.bidStrategy ?? "LOWEST_COST_WITHOUT_CAP";
  const naming = cfg.naming ?? { campaign: "", adset: "", ad: "" };
  const lista = lk.accounts.filter((a) => a.name.toLowerCase().includes(filtro.toLowerCase()));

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
    set(patch as Draft);
  };

  return (
    <div className="space-y-4">
      <Section title={`Contas de anúncio (${accounts.length}/100)`}>
        <div className="flex flex-wrap items-center gap-2">
          <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar contas" className={`${field} w-56`} />
          <button type="button" className="text-sm underline" onClick={todas}>Selecionar todas as disponíveis</button>
          <button type="button" className="text-sm underline" onClick={() => set({ accounts: [] })}>Limpar</button>
        </div>
        <ul className="grid max-h-72 gap-1 overflow-auto sm:grid-cols-2">
          {lista.map((a) => (
            <li key={a.id}>
              <label className={`flex items-start gap-2 rounded-lg border px-2 py-1 text-sm ${a.block ? "opacity-50" : ""}`}>
                <input type="checkbox" className="mt-1" disabled={!!a.block || (!chosen.has(a.id) && accounts.length >= 100)} checked={chosen.has(a.id)} onChange={() => toggle(a.id)} />
                <span className="min-w-0">
                  <span className="block truncate">{a.name}</span>
                  <span className="block text-xs text-muted-foreground">{a.block ?? a.currency ?? ""}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Campanha">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Preset de campanha">
            <select className={`${field} w-full`} defaultValue="" onChange={(e) => e.target.value && aplicarCampanha(e.target.value)}>
              <option value="">Aplicar preset…</option>
              {lk.presets.filter((p) => p.kind === "campaign").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Objetivo">
            <select className={`${field} w-full`} value={cfg.objective ?? "OUTCOME_SALES"} onChange={(e) => set({ objective: e.target.value as Draft["objective"] })}>
              {OBJETIVOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Orçamento">
            <select className={`${field} w-full`} value={budget.mode} onChange={(e) => set({ budget: { ...budget, mode: e.target.value as "CBO" | "ABO" } })}>
              <option value="CBO">Na campanha (CBO)</option>
              <option value="ABO">No conjunto (ABO)</option>
            </select>
          </Field>
          <Field label="Tipo de orçamento">
            <select className={`${field} w-full`} value={budget.type} onChange={(e) => set({ budget: { ...budget, type: e.target.value as "daily" | "lifetime" } })}>
              <option value="daily">Diário</option>
              <option value="lifetime">Total (exige data de término no passo Conjuntos)</option>
            </select>
          </Field>
          <Field label="Valor (na moeda de cada conta)">
            <input type="number" min={0} step="0.01" className={`${field} w-full`} value={budget.amount || ""} onChange={(e) => set({ budget: { ...budget, amount: num(e.target.value) as number } })} />
          </Field>
          <Field label="Estratégia de lance">
            <select className={`${field} w-full`} value={bid} onChange={(e) => set({ bidStrategy: e.target.value as Draft["bidStrategy"] })}>
              {LANCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          {(bid === "COST_CAP" || bid === "LOWEST_COST_WITH_BID_CAP") && (
            <Field label="Valor do lance">
              <input type="number" min={0} step="0.01" className={`${field} w-full`} value={cfg.bidAmount ?? ""} onChange={(e) => set({ bidAmount: num(e.target.value) })} />
            </Field>
          )}
          {bid === "LOWEST_COST_WITH_MIN_ROAS" && (
            <Field label="Meta de ROAS">
              <input type="number" min={0} step="0.01" className={`${field} w-full`} value={cfg.roasGoal ?? ""} onChange={(e) => set({ roasGoal: num(e.target.value) })} />
            </Field>
          )}
        </div>
      </Section>

      <Section title="Estrutura do lote">
        <Field label="Nível do criativo">
          <select className={`${field} w-full`} value={nivel} onChange={(e) => set({ creativeLevel: e.target.value as Draft["creativeLevel"] })}>
            {NIVEIS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-4">
          {nivel === "CAMPAIGN"
            ? <Qtd label="Campanhas por criativo" v={cfg.campaignsPerCreative} on={(v) => set({ campaignsPerCreative: v })} />
            : <Qtd label="Campanhas por conta" v={cfg.campaignCount} on={(v) => set({ campaignCount: v })} />}
          <Qtd label="Conjuntos por campanha" v={cfg.adSetsPerCampaign} on={(v) => set({ adSetsPerCampaign: v })} />
          <Qtd label="Cópias de cada anúncio" v={cfg.adsPerCreative} on={(v) => set({ adsPerCreative: v })} />
        </div>
        <p className="text-xs text-muted-foreground">Limite: {MAX_ADS_PER_JOB} anúncios por lote.</p>
      </Section>

      <Section title="Nomes">
        <Field label="Preset de nomes">
          <select className={`${field} w-full`} defaultValue="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) set({ naming: p.data as Draft["naming"] }); }}>
            <option value="">Aplicar preset…</option>
            {lk.presets.filter((p) => p.kind === "naming").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          {([["campaign", "Campanha"], ["adset", "Conjunto"], ["ad", "Anúncio"]] as const).map(([k, l]) => (
            <Field key={k} label={l}><input className={`${field} w-full`} value={naming[k]} onChange={(e) => set({ naming: { ...naming, [k]: e.target.value } })} /></Field>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Variáveis: {"{conta} {data} {n} {campanha_n} {conjunto_n} {anuncio_n} {criativo} {objetivo} {pais}"}</p>
      </Section>
    </div>
  );
}

const Qtd = ({ label, v, on }: { label: string; v?: number; on: (v: number) => void }) => (
  <Field label={label}><input type="number" min={1} className={`${field} w-full`} value={v ?? ""} onChange={(e) => on(num(e.target.value) as number)} /></Field>
);
