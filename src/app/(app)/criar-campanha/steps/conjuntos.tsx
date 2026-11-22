"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { buildTargeting, type Geo, type TForm } from "@/lib/bulk/plan";
import { listAudiences, searchGeo, searchInterests, type Found } from "../actions";
import type { Draft, StepProps } from "../types";
import { field, Field, Search, Section } from "./ui";

const PLATAFORMAS = [["facebook", "Facebook"], ["instagram", "Instagram"], ["audience_network", "Audience Network"], ["messenger", "Messenger"]] as const;
const EVENTOS = ["PURCHASE", "LEAD", "COMPLETE_REGISTRATION", "ADD_TO_CART", "INITIATE_CHECKOUT", "VIEW_CONTENT"];

// ISO <-> valor de <input type="datetime-local"> (hora local do navegador)
const toLocal = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const toIso = (v: string) => (v ? new Date(v).toISOString() : undefined);

export function Conjuntos({ cfg, set, ui, setUI, lk }: StepProps) {
  const accounts = cfg.accounts ?? [];
  const first = accounts[0]?.adAccountId ?? "";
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
  const sch = cfg.schedule ?? {};
  const precisaPixel = cfg.objective === "OUTCOME_SALES" || cfg.objective === "OUTCOME_LEADS";

  return (
    <div className="space-y-4">
      {!first && <p className="rounded-lg border border-amber-500/50 p-3 text-sm">Selecione ao menos uma conta no passo Campanha para buscar locais e interesses.</p>}

      <Section title="Segmentação">
        <Field label="Preset de segmentação">
          <select className={`${field} w-full`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ targeting: p.data }); setUI({ customTargeting: p.name }); } }}>
            <option value="">Aplicar preset…</option>
            {lk.presets.filter((p) => p.kind === "targeting").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        {ui.customTargeting && <p className="text-sm">Usando o preset “{ui.customTargeting}”. Alterar qualquer campo abaixo substitui a segmentação do preset.</p>}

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

        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Posicionamentos</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={t.platforms.length === 0} onChange={(e) => edit({ platforms: e.target.checked ? [] : ["facebook", "instagram"] })} /> Automáticos (recomendado)</label>
          {t.platforms.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {PLATAFORMAS.map(([v, l]) => (
                <label key={v} className="flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={t.platforms.includes(v)} onChange={(e) => { const p = e.target.checked ? [...t.platforms, v] : t.platforms.filter((x) => x !== v); if (p.length) edit({ platforms: p }); }} /> {l}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </Section>

      <Section title="Otimização e agenda">
        {precisaPixel && (
          <Field label="Evento de conversão">
            <select className={`${field} w-full sm:w-72`} value={cfg.conversionEvent ?? ""} onChange={(e) => set({ conversionEvent: e.target.value || undefined })}>
              <option value="">Padrão do objetivo</option>
              {EVENTOS.map((v) => <option key={v}>{v}</option>)}
            </select>
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Início"><input type="datetime-local" className={`${field} w-full`} value={toLocal(sch.start)} onChange={(e) => set({ schedule: { ...sch, start: toIso(e.target.value) } })} /></Field>
          <Field label="Término" hint="Obrigatório para orçamento total"><input type="datetime-local" className={`${field} w-full`} value={toLocal(sch.end)} onChange={(e) => set({ schedule: { ...sch, end: toIso(e.target.value) } })} /></Field>
        </div>
      </Section>

      <Section title="Por conta: página, Instagram, pixel e públicos">
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta selecionada.</p>}
        <ul className="space-y-3">
          {accounts.map((a) => {
            const info = lk.accounts.find((x) => x.id === a.adAccountId);
            const pages = lk.pages.filter((p) => p.connectionId === info?.connectionId);
            const pixels = lk.pixels.filter((p) => p.adAccountId === a.adAccountId);
            const au = aud[a.adAccountId];
            return (
              <li key={a.adAccountId} className="space-y-2 rounded-lg border p-3">
                <div className="text-sm font-medium">{info?.name ?? a.adAccountId}</div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Field label="Página">
                    <select className={`${field} w-full`} value={a.pageId} onChange={(e) => { const p = pages.find((x) => x.fbPageId === e.target.value); patchAcc(a.adAccountId, { pageId: e.target.value, instagramId: p?.igId ?? undefined }); }}>
                      <option value="">Selecione…</option>
                      {pages.map((p) => <option key={p.id} value={p.fbPageId}>{p.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Instagram">
                    <select className={`${field} w-full`} value={a.instagramId ?? ""} onChange={(e) => patchAcc(a.adAccountId, { instagramId: e.target.value || undefined })}>
                      <option value="">Nenhum</option>
                      {pages.filter((p) => p.igId).map((p) => <option key={p.id} value={p.igId!}>{p.igUser ?? p.igId}</option>)}
                    </select>
                  </Field>
                  <Field label={precisaPixel ? "Pixel" : "Pixel (opcional)"}>
                    <select className={`${field} w-full`} value={a.pixelId ?? ""} onChange={(e) => patchAcc(a.adAccountId, { pixelId: e.target.value || undefined })}>
                      <option value="">Nenhum</option>
                      {pixels.map((p) => <option key={p.fbPixelId} value={p.fbPixelId}>{p.name}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="text-sm">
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
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
    </div>
  );
}

function Chips({ items, onRemove }: { items: { k: string; l: string }[]; onRemove: (k: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((i) => (
        <span key={i.k} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">
          {i.l}<button type="button" aria-label={`Remover ${i.l}`} onClick={() => onRemove(i.k)}>×</button>
        </span>
      ))}
    </div>
  );
}
