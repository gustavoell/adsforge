"use client";
import { Layers, RefreshCw, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { buildTargeting, groupsOf, type Geo, type TForm } from "@/lib/bulk/plan";
import { MAX_ADS_PER_JOB } from "@/lib/bulk/schema";
import { structureSummary } from "@/lib/bulk/wizard";
import { listAudiences, recarregarPixels, searchGeo, searchInterests, type Found } from "../actions";
import type { Draft, PixelOpt, StepProps } from "../types";
import { field, Field, num, OptionCard, Search, Section } from "./ui";

const PLATAFORMAS = [["facebook", "Facebook"], ["instagram", "Instagram"], ["audience_network", "Audience Network"], ["messenger", "Messenger"]] as const;
const NIVEIS = [["AD", "Anúncio (todos os criativos no mesmo conjunto)"], ["ADSET", "Conjunto (um conjunto por criativo)"], ["CAMPAIGN", "Campanha (uma campanha por criativo)"], ["GROUPS", "Grupos (um conjunto por grupo)"]] as const;
const EVENTOS = ["PURCHASE", "LEAD", "COMPLETE_REGISTRATION", "ADD_TO_CART", "INITIATE_CHECKOUT", "VIEW_CONTENT"];

// ISO <-> valor de <input type="datetime-local"> (hora local do navegador)
const toLocal = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const toIso = (v: string) => (v ? new Date(v).toISOString() : undefined);

export function Conjuntos({ cfg, set, ui, setUI, lk }: StepProps) {
  const accounts = cfg.accounts ?? [];
  const ex = cfg.existingCampaign;
  const nivel = cfg.creativeLevel ?? "AD";
  const resumo = structureSummary(cfg, nivel === "GROUPS" ? groupsOf(cfg.creatives ?? [], ui.groupOf) : undefined);
  const first = accounts[0]?.adAccountId ?? "";
  const budget = cfg.budget ?? { mode: "CBO" as const, amount: 0, type: "daily" as const };
  const mode = ex?.budgetMode ?? budget.mode;
  const currencies = [...new Set(accounts.map((a) => lk.accounts.find((x) => x.id === a.adAccountId)?.currency).filter((c): c is string => !!c))];
  const t = ui.tform;
  const edit = (p: Partial<TForm>) => {
    const next = { ...t, ...p };
    setUI({ tform: next, customTargeting: undefined });
    set({ targeting: buildTargeting(next) });
  };
  const addGeo = (f: Found) => {
    const [type, key] = f.key.split(":");
    if (!t.geo.some((g) => g.key === key && g.type === type)) edit({ geo: [...t.geo, { type: type as Geo["type"], key, name: f.name }] });
  };
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });
  const [aud, setAud] = useState<Record<string, Found[] | string>>({});
  const carregarAud = async (id: string) => {
    const r = await listAudiences(id);
    setAud((x) => ({ ...x, [id]: r.ok ? r.results : r.error }));
  };
  // pixels recarregados da Meta por conta (sobrepõem a lista vinda do servidor)
  const [pix, setPix] = useState<Record<string, PixelOpt[]>>({});
  const [pixMsg, setPixMsg] = useState<Record<string, string>>({});
  const [pixBusy, setPixBusy] = useState<string | null>(null);
  const recarregar = async (id: string) => {
    setPixBusy(id);
    const r = await recarregarPixels(id);
    setPixBusy(null);
    if (!r.ok) return setPixMsg((m) => ({ ...m, [id]: r.error }));
    setPix((p) => ({ ...p, [id]: r.pixels.map((x) => ({ adAccountId: id, ...x })) }));
    setPixMsg((m) => ({ ...m, [id]: `${r.pixels.length} pixel(s) encontrado(s).` }));
  };
  const pixelsOf = (id: string) => pix[id] ?? lk.pixels.filter((p) => p.adAccountId === id);
  const sch = cfg.schedule ?? {};
  const precisaPixel = cfg.objective === "OUTCOME_SALES" || cfg.objective === "OUTCOME_LEADS";
  const auto = t.platforms.length === 0;

  return (
    <div className="space-y-3">
      {!first && <p className="rounded-lg border border-amber-500/50 p-3 text-sm">Selecione ao menos uma conta no passo Campanha para buscar locais e interesses.</p>}

      <Section title="Estrutura" icon={Layers}>
        <Field label="Nível do criativo">
          <select className={`${field} w-full sm:w-96`} value={nivel} onChange={(e) => set({ creativeLevel: e.target.value as Draft["creativeLevel"] })}>
            {NIVEIS.filter(([v]) => !(ex && v === "CAMPAIGN")).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <div className="grid gap-2 sm:grid-cols-3">
          {ex ? null : nivel === "CAMPAIGN"
            ? <Qtd label="Campanhas por criativo" v={cfg.campaignsPerCreative} on={(v) => set({ campaignsPerCreative: v })} />
            : <Qtd label="Campanhas por conta" v={cfg.campaignCount} on={(v) => set({ campaignCount: v })} />}
          <Qtd label="Conjuntos por campanha" v={cfg.adSetsPerCampaign} on={(v) => set({ adSetsPerCampaign: v })} />
          <Qtd label="Cópias de cada anúncio" v={cfg.adsPerCreative} on={(v) => set({ adsPerCreative: v })} />
        </div>
        <p className="rounded-lg bg-muted/30 px-3 py-2 text-xs" aria-live="polite">{resumo ? resumo.line : "Complete contas, criativos e quantidades para ver o resumo."} <span className="text-[11px] text-muted-foreground">(limite de {MAX_ADS_PER_JOB} anúncios)</span></p>
      </Section>

      {ex?.budgetMode !== "CBO" && (
        <Section title="Orçamento" icon={Wallet} info="CBO: um orçamento para a campanha inteira, que a Meta distribui entre os conjuntos. ABO: o valor vale para cada conjunto. Diário gasta por dia; Total gasta até a data de término.">
          <div className="flex flex-wrap items-end gap-4">
            <Field label={`${mode === "CBO" ? "Orçamento da campanha" : "Orçamento por conjunto"} (${currencies.join("/") || "moeda da conta"}) *`} hint={currencies.length > 1 ? "Mesmo número em cada moeda, sem conversão." : "Na moeda de cada conta selecionada."}>
              <input type="number" min={0} step="0.01" className={`${field} w-44`} value={budget.amount || ""} onChange={(e) => set({ budget: { ...budget, amount: num(e.target.value) as number } })} />
            </Field>
            {!ex && (
              <Field label="Tipo de orçamento">
                <select className={`${field} w-36`} value={budget.type} onChange={(e) => set({ budget: { ...budget, type: e.target.value as "daily" | "lifetime" } })}>
                  <option value="daily">Diário</option><option value="lifetime">Total</option>
                </select>
              </Field>
            )}
          </div>
          {currencies.length > 1 && <p className="text-xs text-amber-500">Há contas em moedas diferentes ({currencies.join(", ")}): o mesmo número vale em cada moeda (ex.: 50 = R$ 50 e US$ 50), sem conversão.</p>}
        </Section>
      )}

      <Section title="Conversão" hint={precisaPixel ? "Vendas e Cadastros precisam de um pixel por conta." : "Pixel é opcional para este objetivo."}>
        {precisaPixel && (
          <Field label="Evento de conversão">
            <select className={`${field} w-full sm:w-72`} value={cfg.conversionEvent ?? ""} onChange={(e) => set({ conversionEvent: e.target.value || undefined })}>
              <option value="">Padrão do objetivo</option>
              {EVENTOS.map((v) => <option key={v}>{v}</option>)}
            </select>
          </Field>
        )}
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta selecionada.</p>}
        <ul className="space-y-2">
          {accounts.map((a) => {
            const info = lk.accounts.find((x) => x.id === a.adAccountId);
            const pode = !info?.block; // block já embute canAct (dono/gestor com a conta liberada)
            return (
              <li key={a.adAccountId} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 p-3 text-sm">
                <span className="w-56 truncate font-medium">{info?.name ?? a.adAccountId}</span>
                <select aria-label={`Pixel de ${info?.name ?? a.adAccountId}`} className={`${field} min-w-56 flex-1`} value={a.pixelId ?? ""} onChange={(e) => patchAcc(a.adAccountId, { pixelId: e.target.value || undefined })}>
                  <option value="">{precisaPixel ? "Selecione o pixel…" : "Nenhum"}</option>
                  {pixelsOf(a.adAccountId).map((p) => <option key={p.fbPixelId} value={p.fbPixelId}>{p.name}</option>)}
                </select>
                <Button type="button" size="sm" variant="outline" disabled={!pode || pixBusy === a.adAccountId} title={pode ? undefined : "Sem permissão nesta conta"} onClick={() => void recarregar(a.adAccountId)}>
                  <RefreshCw className={pixBusy === a.adAccountId ? "animate-spin" : ""} /> Recarregar
                </Button>
                {pixMsg[a.adAccountId] && <span className="text-xs text-muted-foreground">{pixMsg[a.adAccountId]}</span>}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Público" hint="Escolha um público salvo ou monte a segmentação aqui.">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Público salvo">
            <select className={`${field} w-72`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ targeting: p.data }); setUI({ customTargeting: p.name }); } }}>
              <option value="">Escolher da página Públicos…</option>
              {lk.presets.filter((p) => p.kind === "targeting").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Link href="/publicos" target="_blank" className="pb-1.5 text-sm underline">Gerenciar públicos</Link>
        </div>
        {ui.customTargeting && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">Usando o público “{ui.customTargeting}”. Alterar qualquer campo abaixo substitui a segmentação dele.</p>}

        <Field label="Locais (país, região ou cidade)">
          <Search placeholder="Digite ao menos 2 letras" run={(q) => searchGeo(first, q)} onPick={addGeo} />
        </Field>
        <Chips items={t.geo.map((g) => ({ k: g.type + g.key, l: g.name }))} onRemove={(k) => edit({ geo: t.geo.filter((g) => g.type + g.key !== k) })} />

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Idade mínima"><input type="number" min={13} max={65} className={`${field} w-full`} value={t.ageMin} onChange={(e) => edit({ ageMin: Number(e.target.value) || 18 })} /></Field>
          <Field label="Idade máxima"><input type="number" min={13} max={65} className={`${field} w-full`} value={t.ageMax} onChange={(e) => edit({ ageMax: Number(e.target.value) || 65 })} /></Field>
          <Field label="Gênero">
            <select className={`${field} w-full`} value={t.gender} onChange={(e) => edit({ gender: e.target.value as TForm["gender"] })}>
              <option value="all">Todos</option><option value="1">Homens</option><option value="2">Mulheres</option>
            </select>
          </Field>
        </div>

        <Field label="Interesses">
          <Search placeholder="Digite ao menos 2 letras" run={(q) => searchInterests(first, q)} onPick={(f) => !t.interests.some((i) => i.id === f.key) && edit({ interests: [...t.interests, { id: f.key, name: f.name }] })} />
        </Field>
        <Chips items={t.interests.map((i) => ({ k: i.id, l: i.name }))} onRemove={(k) => edit({ interests: t.interests.filter((i) => i.id !== k) })} />

        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={t.advantage} onChange={(e) => edit({ advantage: e.target.checked })} /> Público Advantage+ (a Meta pode ampliar o público)</label>

        {accounts.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Públicos personalizados por conta</summary>
            <ul className="mt-2 space-y-2">
              {accounts.map((a) => {
                const au = aud[a.adAccountId];
                return (
                  <li key={a.adAccountId} className="rounded-lg border border-white/10 p-3">
                    <div className="mb-1 font-medium">{lk.accounts.find((x) => x.id === a.adAccountId)?.name ?? a.adAccountId}</div>
                    <Button type="button" size="xs" variant="outline" onClick={() => void carregarAud(a.adAccountId)}>Carregar públicos da conta</Button>
                    {typeof au === "string" && <span className="ml-2 text-destructive">{au}</span>}
                    {Array.isArray(au) && au.length === 0 && <span className="ml-2 text-muted-foreground">Nenhum público encontrado.</span>}
                    {Array.isArray(au) && (
                      <ul className="mt-1 grid max-h-32 gap-1 overflow-auto sm:grid-cols-2">
                        {au.map((x) => (
                          <li key={x.key}><label className="flex items-center gap-1">
                            <input type="checkbox" checked={a.customAudienceIds?.includes(x.key) ?? false} onChange={(e) => patchAcc(a.adAccountId, { customAudienceIds: e.target.checked ? [...(a.customAudienceIds ?? []), x.key] : (a.customAudienceIds ?? []).filter((i) => i !== x.key) })} /> {x.name}
                          </label></li>
                        ))}
                      </ul>
                    )}
                    {!!a.customAudienceIds?.length && <p className="text-xs text-muted-foreground">{a.customAudienceIds.length} público(s) selecionado(s).</p>}
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </Section>

      <Section title="Posicionamentos">
        <div role="radiogroup" aria-label="Posicionamentos" className="grid gap-2 sm:grid-cols-2">
          <OptionCard on={auto} onClick={() => edit({ platforms: [] })} title="Automáticos (recomendado)" text="A Meta escolhe onde o anúncio rende mais." />
          <OptionCard on={!auto} onClick={() => auto && edit({ platforms: ["facebook", "instagram"] })} title="Manuais" text="Você escolhe as plataformas." />
        </div>
        {!auto && (
          <div className="flex flex-wrap gap-4">
            {PLATAFORMAS.map(([v, l]) => (
              <label key={v} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={t.platforms.includes(v)} onChange={(e) => { const p = e.target.checked ? [...t.platforms, v] : t.platforms.filter((x) => x !== v); if (p.length) edit({ platforms: p }); }} /> {l}
              </label>
            ))}
          </div>
        )}
      </Section>

      <Section title="Agendamento">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Início" hint="Vazio = começa ao ativar"><input type="datetime-local" className={`${field} w-full`} value={toLocal(sch.start)} onChange={(e) => set({ schedule: { ...sch, start: toIso(e.target.value) } })} /></Field>
          <Field label="Término" hint={cfg.budget?.type === "lifetime" ? "Obrigatório para orçamento total" : "Opcional"}><input type="datetime-local" className={`${field} w-full`} value={toLocal(sch.end)} onChange={(e) => set({ schedule: { ...sch, end: toIso(e.target.value) } })} /></Field>
        </div>
      </Section>
    </div>
  );
}

const Qtd = ({ label, v, on }: { label: string; v?: number; on: (v: number) => void }) => (
  <Field label={label}><input type="number" min={1} className={`${field} w-full`} value={v ?? ""} onChange={(e) => on(num(e.target.value) as number)} /></Field>
);

function Chips({ items, onRemove }: { items: { k: string; l: string }[]; onRemove: (k: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((i) => (
        <span key={i.k} className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2 py-0.5 text-xs">
          {i.l}<button type="button" aria-label={`Remover ${i.l}`} onClick={() => onRemove(i.k)}>×</button>
        </span>
      ))}
    </div>
  );
}
