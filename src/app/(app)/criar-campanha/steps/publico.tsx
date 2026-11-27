"use client";
import { Landmark, Settings2, Users, Wand2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { buildTargeting, type Geo, type TForm } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { calcularAlcance, listAudiences, searchGeo, searchInterests, searchLocales, sugerirDsa, type Found } from "../actions";
import type { Draft, StepProps } from "../types";
import { Eyebrow, field, Field, InfoTip, Search, Section, Segmented, Switch } from "./ui";
import { Select } from "@/components/app/select";

const PLATAFORMAS = [["facebook", "Facebook"], ["instagram", "Instagram"], ["audience_network", "Audience Network"], ["messenger", "Messenger"]] as const;
type AudField = "customAudienceIds" | "excludedAudienceIds";

export function PublicoSections({ cfg, set, ui, setUI, lk }: StepProps) {
  const accounts = cfg.accounts ?? [];
  const first = accounts[0]?.adAccountId ?? "";
  const t = ui.tform;
  const edit = (p: Partial<TForm>) => {
    const next = { ...t, ...p };
    setUI({ tform: next, customTargeting: undefined });
    set({ targeting: buildTargeting(next) });
  };
  const geoOf = (f: Found): Geo | null => {
    const [type, key] = f.key.split(":");
    return type === "country" || type === "region" || type === "city" ? { type, key, name: f.name, ...(f.country ? { country: f.country } : {}) } : null;
  };
  const addGeo = (field: "geo" | "excludedGeo") => (f: Found) => {
    const g = geoOf(f);
    const list = t[field] ?? [];
    if (g && !list.some((x) => x.key === g.key && x.type === g.type)) edit({ [field]: [...list, g] });
  };
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });

  // públicos personalizados de cada conta, carregados sob demanda
  const [aud, setAud] = useState<Record<string, Found[] | string>>({});
  const carregarAud = async (id: string) => {
    const r = await listAudiences(id);
    setAud((x) => ({ ...x, [id]: r.ok ? r.results : r.error }));
  };

  // alcance estimado da segmentação atual (vale só para a que foi calculada)
  const key = JSON.stringify(cfg.targeting ?? {});
  const [reach, setReach] = useState<{ key: string; busy?: boolean; text?: string; error?: string } | null>(null);
  const calcular = async () => {
    setReach({ key, busy: true });
    const r = await calcularAlcance(first, cfg.targeting ?? {});
    setReach(r.ok ? { key, text: `${r.lower.toLocaleString("pt-BR")} – ${r.upper.toLocaleString("pt-BR")} pessoas` } : { key, error: r.error });
  };
  const alcance = reach?.key === key ? reach : null;

  const auto = t.platforms.length === 0;
  const devices = t.devices?.length ? t.devices : (["mobile", "desktop"] as const);
  const soCelular = (t.os && t.os !== "all") || t.wifiOnly;
  const toggleDevice = (d: "mobile" | "desktop", on: boolean) => {
    const next = on ? [...new Set([...devices, d])] : devices.filter((x) => x !== d);
    if (next.length) edit({ devices: next.length === 2 ? undefined : [...next] });
  };

  return (
    <>
      <Section title="Público-alvo" icon={Users}
        right={<label className="flex items-center gap-2 text-[14px]">Advantage+ público<InfoTip text="A Meta pode ampliar o público além das suas sugestões para achar mais resultados. Idade e locais continuam como limites." /><Switch on={t.advantage} onChange={(v) => edit({ advantage: v, ...(v ? { ageMax: 65, ageMin: Math.min(t.ageMin, 25) } : {}) })} label="Advantage+ público" /></label>}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Usar público salvo">
            <Select className={`${field} w-72`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ targeting: p.data }); setUI({ customTargeting: p.name }); } }}>
              <option value="">Escolher da página Públicos…</option>
              {lk.presets.filter((p) => p.kind === "targeting").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Link href="/publicos" target="_blank" className="pb-1.5 text-sm underline">Gerenciar públicos</Link>
        </div>
        {ui.customTargeting && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">Usando o público “{ui.customTargeting}”. Alterar qualquer campo abaixo substitui a segmentação dele.</p>}

        <Eyebrow>Controles</Eyebrow>
        <Field label="Localizações (país, região ou cidade)">
          <Search placeholder="Digite ao menos 2 letras" run={(q) => searchGeo(first, q)} onPick={addGeo("geo")} />
        </Field>
        <Chips items={t.geo.map((g) => ({ k: g.type + g.key, l: g.name }))} onRemove={(k) => edit({ geo: t.geo.filter((g) => g.type + g.key !== k) })} />
        <Field label="Excluir localização">
          <Search placeholder="Digite ao menos 2 letras" run={(q) => searchGeo(first, q)} onPick={addGeo("excludedGeo")} />
        </Field>
        <Chips items={(t.excludedGeo ?? []).map((g) => ({ k: g.type + g.key, l: g.name }))} onRemove={(k) => edit({ excludedGeo: (t.excludedGeo ?? []).filter((g) => g.type + g.key !== k) })} />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Idade mínima" hint={t.advantage ? "Com Advantage+ a idade mínima vai até 25 e a máxima fica em 65." : undefined}><input type="number" min={13} max={t.advantage ? 25 : 65} className={`${field} w-full`} value={t.ageMin} onChange={(e) => edit({ ageMin: Math.min(Number(e.target.value) || 18, t.advantage ? 25 : 65) })} /></Field>
          {!t.advantage && <Field label="Idade máxima"><input type="number" min={13} max={65} className={`${field} w-full`} value={t.ageMax} onChange={(e) => edit({ ageMax: Number(e.target.value) || 65 })} /></Field>}
        </div>

        <Field label="Idiomas">
          <Search placeholder="Digite ao menos 2 letras" run={(q) => searchLocales(first, q)} onPick={(f) => !(t.locales ?? []).some((l) => String(l.id) === f.key) && edit({ locales: [...(t.locales ?? []), { id: Number(f.key), name: f.name }] })} />
        </Field>
        <Chips items={(t.locales ?? []).map((l) => ({ k: String(l.id), l: l.name }))} onRemove={(k) => edit({ locales: (t.locales ?? []).filter((l) => String(l.id) !== k) })} />

        <AudiencePicker title="Excluir públicos personalizados" field="excludedAudienceIds" accounts={accounts} lk={lk} aud={aud} load={carregarAud} patch={patchAcc} />

        <Eyebrow>Sugestões</Eyebrow>
        <AudiencePicker title="Incluir públicos personalizados" field="customAudienceIds" accounts={accounts} lk={lk} aud={aud} load={carregarAud} patch={patchAcc} />

        {t.advantage && (
          <Field label="Faixa etária sugerida" hint="A Meta começa por essa faixa e pode ir além.">
            <span className="flex items-center gap-2">
              <input type="number" aria-label="Idade sugerida mínima" min={18} max={65} className={`${field} w-24`} value={t.ageRange?.[0] ?? t.ageMin} onChange={(e) => edit({ ageRange: [Number(e.target.value) || 18, Math.max(t.ageRange?.[1] ?? t.ageMax, Number(e.target.value) || 18)] })} />
              <span className="text-sm">a</span>
              <input type="number" aria-label="Idade sugerida máxima" min={18} max={65} className={`${field} w-24`} value={t.ageRange?.[1] ?? t.ageMax} onChange={(e) => edit({ ageRange: [Math.min(t.ageRange?.[0] ?? t.ageMin, Number(e.target.value) || 65), Number(e.target.value) || 65] })} />
            </span>
          </Field>
        )}
        <div className="space-y-1">
          <span className="text-xs font-medium">Gênero</span>
          <div><Segmented value={t.gender} onChange={(v) => edit({ gender: v })} options={[{ value: "all", label: "Todos" }, { value: "1", label: "Masculino" }, { value: "2", label: "Feminino" }]} /></div>
        </div>
        <Field label="Interesses">
          <Search placeholder="Digite ao menos 2 letras" run={(q) => searchInterests(first, q)} onPick={(f) => !t.interests.some((i) => i.id === f.key) && edit({ interests: [...t.interests, { id: f.key, name: f.name }] })} />
        </Field>
        <Chips items={t.interests.map((i) => ({ k: i.id, l: i.name }))} onRemove={(k) => edit({ interests: t.interests.filter((i) => i.id !== k) })} />
        <Field label="Excluir interesses">
          <Search placeholder="Digite ao menos 2 letras" run={(q) => searchInterests(first, q)} onPick={(f) => !(t.excludedInterests ?? []).some((i) => i.id === f.key) && edit({ excludedInterests: [...(t.excludedInterests ?? []), { id: f.key, name: f.name }] })} />
        </Field>
        <Chips items={(t.excludedInterests ?? []).map((i) => ({ k: i.id, l: i.name }))} onRemove={(k) => edit({ excludedInterests: (t.excludedInterests ?? []).filter((i) => i.id !== k) })} />
      </Section>

      {targetsEU(cfg.targeting) && <TransparenciaUE dsa={cfg.dsa} set={set} first={first} />}

      <Section title="Alcance estimado" hint="Estimativa da Meta para a segmentação acima (primeira conta selecionada).">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" variant="outline" disabled={!first || alcance?.busy} onClick={() => void calcular()}>{alcance?.busy ? "Calculando…" : "Calcular alcance"}</Button>
          {alcance?.text && <span className="text-sm font-medium" role="status">{alcance.text}</span>}
          {alcance?.error && <span className="text-sm text-destructive" role="alert">{alcance.error}</span>}
          {reach && !alcance && <span className="text-xs text-muted-foreground">A segmentação mudou; calcule de novo.</span>}
        </div>
      </Section>

      <details className="group rounded-[14px] border border-border bg-card p-4">
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><Settings2 className="size-4 text-primary" />Configurações avançadas do conjunto</summary>
        <div className="mt-3 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[14px] font-medium">Posicionamentos Advantage+<InfoTip text="Ligado: a Meta escolhe onde o anúncio rende mais. Desligado: você escolhe as plataformas." /></span>
              <Switch on={auto} label="Posicionamentos Advantage+" onChange={(v) => edit({ platforms: v ? [] : ["facebook", "instagram"] })} />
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
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium">Dispositivos</span>
            <div className="flex gap-4">
              {([["mobile", "Celular"], ["desktop", "Computador"]] as const).map(([v, l]) => (
                <label key={v} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" disabled={!!soCelular && v === "desktop"} checked={soCelular ? v === "mobile" : devices.includes(v)} onChange={(e) => toggleDevice(v, e.target.checked)} /> {l}
                </label>
              ))}
            </div>
            {soCelular && <p className="text-[11px] text-muted-foreground">Sistema móvel e Apenas Wi-Fi valem só para celular.</p>}
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium">Sistema móvel</span>
            <div><Segmented value={t.os ?? "all"} onChange={(v) => edit({ os: v })} options={[{ value: "all", label: "Android e iOS" }, { value: "android", label: "Android" }, { value: "ios", label: "iOS" }]} /></div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-medium">Apenas Wi-Fi</span>
            <Switch on={!!t.wifiOnly} label="Apenas Wi-Fi" onChange={(v) => edit({ wifiOnly: v || undefined })} />
          </div>
        </div>
      </details>
    </>
  );
}

// DSA: a Meta só publica na UE com beneficiário e pagador; um valor vale para todos os conjuntos do lote
function TransparenciaUE({ dsa = { beneficiary: "", payor: "" }, set, first }: { dsa?: Draft["dsa"]; set: StepProps["set"]; first: string }) {
  const [igual, setIgual] = useState(() => dsa.payor === dsa.beneficiary);
  const [sug, setSug] = useState<{ busy?: boolean; text?: string; error?: string }>({});
  const salvar = (beneficiary: string, payor: string) => set({ dsa: { beneficiary, payor } });
  const sugerir = async () => {
    setSug({ busy: true });
    const r = await sugerirDsa(first);
    if (r.ok) salvar(r.value, igual || !dsa.payor.trim() ? r.value : dsa.payor); // não apaga um pagador diferente já digitado
    setSug(r.ok ? { text: "Sugestão da Meta para a primeira conta. Confira antes de publicar." } : { error: r.error });
  };
  return (
    <Section title="Transparência na União Europeia" icon={Landmark} hint="A segmentação alcança a União Europeia: a Meta exige informar quem se beneficia e quem paga pelos anúncios. Vale para todos os conjuntos."
      right={<Button type="button" size="sm" variant="outline" disabled={!first || sug.busy} onClick={() => void sugerir()}><Wand2 /> {sug.busy ? "Buscando…" : "Sugerir"}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Beneficiário" hint="Pessoa ou empresa que se beneficia do anúncio.">
          <input maxLength={512} className={`${field} w-full`} value={dsa.beneficiary} onChange={(e) => salvar(e.target.value, igual ? e.target.value : dsa.payor)} />
        </Field>
        <Field label="Pagador" hint="Pessoa ou empresa que paga pelo anúncio.">
          <input maxLength={512} disabled={igual} className={`${field} w-full`} value={igual ? dsa.beneficiary : dsa.payor} onChange={(e) => salvar(dsa.beneficiary, e.target.value)} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={igual} onChange={(e) => { setIgual(e.target.checked); if (e.target.checked) salvar(dsa.beneficiary, dsa.beneficiary); }} /> Pagador é o mesmo que o beneficiário
      </label>
      {sug.text && <p role="status" className="text-xs text-muted-foreground">{sug.text}</p>}
      {sug.error && <p role="alert" className="text-xs text-destructive">{sug.error}</p>}
    </Section>
  );
}

function AudiencePicker({ title, field: f, accounts, lk, aud, load, patch }: { title: string; field: AudField; accounts: NonNullable<Draft["accounts"]>; lk: StepProps["lk"]; aud: Record<string, Found[] | string>; load: (id: string) => Promise<void>; patch: (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => void }) {
  if (!accounts.length) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs font-medium">{title}{accounts.some((a) => a[f]?.length) && <span className="ml-2 text-muted-foreground">({accounts.reduce((n, a) => n + (a[f]?.length ?? 0), 0)})</span>}</summary>
      <ul className="mt-2 space-y-2">
        {accounts.map((a) => {
          const au = aud[a.adAccountId];
          const ids = a[f] ?? [];
          return (
            <li key={a.adAccountId} className="rounded-lg border border-white/10 p-3">
              <div className="mb-1 font-medium">{lk.accounts.find((x) => x.id === a.adAccountId)?.name ?? a.adAccountId}</div>
              <Button type="button" size="xs" variant="outline" onClick={() => void load(a.adAccountId)}>Carregar públicos da conta</Button>
              {typeof au === "string" && <span className="ml-2 text-destructive">{au}</span>}
              {Array.isArray(au) && au.length === 0 && <span className="ml-2 text-muted-foreground">Nenhum público encontrado.</span>}
              {Array.isArray(au) && (
                <ul className="mt-1 grid max-h-32 gap-1 overflow-auto sm:grid-cols-2">
                  {au.map((x) => (
                    <li key={x.key}><label className="flex items-center gap-1">
                      <input type="checkbox" checked={ids.includes(x.key)} onChange={(e) => patch(a.adAccountId, { [f]: e.target.checked ? [...ids, x.key] : ids.filter((i) => i !== x.key) })} /> {x.name}
                    </label></li>
                  ))}
                </ul>
              )}
              {!!ids.length && <p className="text-xs text-muted-foreground">{ids.length} público(s) selecionado(s).</p>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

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
