"use client";
import { Ban, ChevronDown, Crosshair, Landmark, Languages, MapPin, Monitor, Plus, RefreshCw, Settings2, SlidersHorizontal, Smartphone, Sparkles, UserMinus, UserPlus, Users, Wand2, Wifi, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { buildTargeting, type Geo, type TForm } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { cn } from "@/lib/utils";
import { calcularAlcance, listAudiences, searchGeo, searchInterests, searchLocales, sugerirDsa, type Found } from "../actions";
import type { Draft, StepProps } from "../types";
import { field, Field, InfoTip, Search, Section, Switch } from "./ui";
import { addBtn, Box, BoxTitle, Chips, Colapso, Lbl } from "./c3";
import { Select } from "@/components/app/select";

const PLATAFORMAS = [["facebook", "Facebook"], ["instagram", "Instagram"], ["audience_network", "Audience Network"], ["messenger", "Messenger"]] as const;
type AudField = "customAudienceIds" | "excludedAudienceIds";
const IDADES = Array.from({ length: 53 }, (_, i) => i + 13); // 13 a 65
// campo de busca com cara de botão "+ Adicionar …" (28px), na mesma linha das fichas
const pill = "h-7 w-56 rounded-[8px] px-2.5 text-[12px] font-medium placeholder:text-blue-300";

// idade em lista (65 = "65+"), como na referência
function Idade({ label, value, min = 13, max = 65, on }: { label: string; value: number; min?: number; max?: number; on: (v: number) => void }) {
  return (
    <Select aria-label={label} className={`${field} w-[85px] text-foreground`} value={value} onChange={(e) => on(Number(e.target.value))}>
      {IDADES.filter((a) => a >= min && a <= max).map((a) => <option key={a} value={a}>{a === 65 ? "65+" : String(a)}</option>)}
    </Select>
  );
}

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

  const geoItems = (l: Geo[]) => l.map((g) => ({ k: g.type + g.key, l: g.name }));
  const exGeo = t.excludedGeo ?? [];
  const exInt = t.excludedInterests ?? [];
  const [exGeoOpen, setExGeoOpen] = useState(false);
  const [exIntOpen, setExIntOpen] = useState(false);
  const [advOpen, setAdvOpen] = useState(true);
  const sugMin = Math.max(18, t.ageRange?.[0] ?? t.ageMin);
  const sugMax = Math.max(sugMin, t.ageRange?.[1] ?? t.ageMax);

  return (
    <>
      <Section title="Público-Alvo" icon={Crosshair}
        right={
          <label className="flex items-center gap-2 text-[13px] font-semibold" title="A Meta pode ampliar o público além das suas sugestões para achar mais resultados. Idade e locais continuam como limites.">
            <Switch tone="green" on={t.advantage} onChange={(v) => edit({ advantage: v, ...(v ? { ageMax: 65, ageMin: Math.min(t.ageMin, 25) } : {}) })} label="Advantage+ público" />
            <span className={cn("flex items-center gap-1 transition-colors", t.advantage ? "text-emerald-400" : "text-muted-foreground")}><Sparkles className="size-3.5" />Advantage+</span>
          </label>
        }>
        <div className="flex items-center gap-2">
          <Select aria-label="Usar um público salvo" className={`${field} min-w-0 flex-1`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ targeting: p.data }); setUI({ customTargeting: p.name }); } }}>
            <option value="">Usar um público salvo</option>
            {lk.presets.filter((p) => p.kind === "targeting").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Link href="/publicos" target="_blank" aria-label="Gerenciar públicos" title="Gerenciar públicos" className="flex size-9 shrink-0 items-center justify-center rounded-[8px] border border-white/13 bg-white/[0.04] text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground"><Settings2 className="size-4" /></Link>
        </div>
        {ui.customTargeting && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">Usando o público “{ui.customTargeting}”. Alterar qualquer campo abaixo substitui a segmentação dele.</p>}

        <Colapso open icon={SlidersHorizontal} title="Controles" info={<InfoTip text="Onde e para quem o anúncio pode aparecer." />}>
          <Box className="space-y-2">
            <BoxTitle icon={MapPin}>Localizações<InfoTip text="Países, estados ou cidades onde o anúncio pode aparecer." /></BoxTitle>
            <div className="flex flex-wrap items-center gap-1.5">
              <Chips red className="contents" items={geoItems(t.geo)} onRemove={(k) => edit({ geo: t.geo.filter((g) => g.type + g.key !== k) })} />
              <Search inputClassName={pill} placeholder="+ Adicionar localização" run={(q) => searchGeo(first, q)} onPick={addGeo("geo")} />
            </div>
            <p className="text-[11px] text-muted-foreground">País • Estado • Cidade</p>
          </Box>
          <div className="space-y-2">
            <button type="button" aria-expanded={exGeoOpen || exGeo.length > 0} onClick={() => setExGeoOpen(!exGeoOpen)} className="inline-flex h-7 items-center gap-1.5 rounded-[8px] border border-red-500/50 bg-red-500/10 px-2.5 text-[12px] font-medium text-red-400 transition-colors hover:bg-red-500/20"><Ban className="size-3.5" />Excluir localização</button>
            {(exGeoOpen || exGeo.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Chips red className="contents" items={geoItems(exGeo)} onRemove={(k) => edit({ excludedGeo: exGeo.filter((g) => g.type + g.key !== k) })} />
                <Search inputClassName={pill} placeholder="+ Local a excluir" run={(q) => searchGeo(first, q)} onPick={addGeo("excludedGeo")} />
              </div>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Box className="space-y-2">
              <BoxTitle icon={Users}>Faixa Etária</BoxTitle>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                Mínima <Idade label="Idade mínima" value={t.ageMin} max={t.advantage ? 25 : 65} on={(v) => edit({ ageMin: v, ...(!t.advantage && t.ageMax < v ? { ageMax: v } : {}) })} />
                {/* sem Advantage+ a máxima é limite de verdade: fica aqui em Controles, não em Sugestões */}
                {!t.advantage && <>Máxima <Idade label="Idade máxima" value={t.ageMax} min={t.ageMin} on={(v) => edit({ ageMax: v })} /></>}
              </div>
              {t.advantage && <p className="text-[11px] text-muted-foreground">Com Advantage+ a mínima vai até 25 e a máxima fica em 65.</p>}
            </Box>
            <Box className="space-y-2">
              <BoxTitle icon={Languages}>Idiomas<InfoTip text="Mostra o anúncio só para quem usa o Facebook nestes idiomas. Vazio = todos." /></BoxTitle>
              <div className="flex flex-wrap items-center gap-1.5">
                <Chips red className="contents" items={(t.locales ?? []).map((l) => ({ k: String(l.id), l: l.name }))} onRemove={(k) => edit({ locales: (t.locales ?? []).filter((l) => String(l.id) !== k) })} />
                <Search inputClassName={cn(pill, "w-36")} placeholder="+ Adicionar" run={(q) => searchLocales(first, q)} onPick={(f) => !(t.locales ?? []).some((l) => String(l.id) === f.key) && edit({ locales: [...(t.locales ?? []), { id: Number(f.key), name: f.name }] })} />
              </div>
            </Box>
          </div>
          <AudiencePicker icon={UserMinus} title="Excluir Públicos Personalizados" info="Pessoas destes públicos não veem o anúncio." field="excludedAudienceIds" accounts={accounts} lk={lk} aud={aud} load={carregarAud} patch={patchAcc} />
        </Colapso>

        <Colapso open icon={Wand2} title="Sugestões de Público" info={<InfoTip text="Dicas para a Meta: ela pode ir além delas com Advantage+." />}>
          <AudiencePicker icon={UserPlus} title="Incluir Públicos Personalizados" info="Públicos da conta usados como ponto de partida." field="customAudienceIds" accounts={accounts} lk={lk} aud={aud} load={carregarAud} patch={patchAcc} />
          <div className="grid gap-3 sm:grid-cols-2">
            {t.advantage && (
              <Box className="space-y-2">
                <BoxTitle icon={Users}>Faixa Etária Sugerida</BoxTitle>
                <span className="flex items-center gap-2">
                  <Idade label="Idade sugerida mínima" min={18} value={sugMin} on={(v) => edit({ ageRange: [v, Math.max(sugMax, v)] })} />
                  <span className="text-sm text-muted-foreground">-</span>
                  <Idade label="Idade sugerida máxima" min={sugMin} value={sugMax} on={(v) => edit({ ageRange: [Math.min(sugMin, v), v] })} />
                </span>
              </Box>
            )}
            <Box className={cn("space-y-2", !t.advantage && "sm:col-span-2")}>
              <BoxTitle icon={Users}>Gênero</BoxTitle>
              <div role="radiogroup" aria-label="Gênero" className="grid grid-cols-3 gap-2">
                {([["all", "Todos"], ["1", "Masculino"], ["2", "Feminino"]] as const).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={t.gender === v} onClick={() => edit({ gender: v })} className={cn("h-8 rounded-[8px] border text-[13px] font-medium transition-colors", t.gender === v ? "border-primary bg-primary text-white" : "border-white/13 bg-white/[0.04] hover:bg-white/[0.08]")}>{l}</button>
                ))}
              </div>
            </Box>
          </div>
          <Box className="space-y-2">
            <Search inputClassName="h-8 text-[13px] font-medium placeholder:text-foreground" placeholder="+ Adicionar interesse ou comportamento" run={(q) => searchInterests(first, q)} onPick={(f) => !t.interests.some((i) => i.id === f.key) && edit({ interests: [...t.interests, { id: f.key, name: f.name }] })} />
            <Chips items={t.interests.map((i) => ({ k: i.id, l: i.name }))} onRemove={(k) => edit({ interests: t.interests.filter((i) => i.id !== k) })} />
          </Box>
          <div className="space-y-2">
            <button type="button" aria-expanded={exIntOpen || exInt.length > 0} onClick={() => setExIntOpen(!exIntOpen)} className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground"><Ban className="size-3.5" />Excluir interesses ou comportamentos</button>
            {(exIntOpen || exInt.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Chips red className="contents" items={exInt.map((i) => ({ k: i.id, l: i.name }))} onRemove={(k) => edit({ excludedInterests: exInt.filter((i) => i.id !== k) })} />
                <Search inputClassName={pill} placeholder="+ Interesse a excluir" run={(q) => searchInterests(first, q)} onPick={(f) => !exInt.some((i) => i.id === f.key) && edit({ excludedInterests: [...exInt, { id: f.key, name: f.name }] })} />
              </div>
            )}
          </div>
        </Colapso>

        <Box className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="block text-[13px] font-semibold">Alcance estimado</span>
            <span className="block text-[11px] text-muted-foreground">Calcule o alcance estimado desta segmentação antes de publicar (primeira conta selecionada).</span>
            {alcance?.text && <span className="mt-1 block text-sm font-medium" role="status">{alcance.text}</span>}
            {alcance?.error && <span className="mt-1 block text-sm text-destructive" role="alert">{alcance.error}</span>}
            {reach && !alcance && <span className="mt-1 block text-xs text-muted-foreground">A segmentação mudou; calcule de novo.</span>}
          </div>
          <Button type="button" size="sm" variant="outline" disabled={!first || alcance?.busy} onClick={() => void calcular()}><RefreshCw className={alcance?.busy ? "animate-spin" : ""} /> {alcance?.busy ? "Calculando…" : "Calcular alcance"}</Button>
        </Box>
      </Section>

      {targetsEU(cfg.targeting) && <TransparenciaUE dsa={cfg.dsa} set={set} first={first} />}

      <section className="rounded-[14px] border border-border bg-card p-4">
        <button type="button" aria-expanded={advOpen} onClick={() => setAdvOpen(!advOpen)} className="flex w-full items-center justify-between gap-3 text-left text-[16px] font-semibold leading-none">
          Configurações Avançadas do Conjunto<ChevronDown className={cn("size-4 text-muted-foreground transition-transform", advOpen && "rotate-180")} />
        </button>
        {advOpen && (
          <div className="mt-4 space-y-3">
            <h3 className="flex items-center gap-1.5 text-[13px] font-semibold"><Sparkles className="size-3.5 text-primary" />Posicionamentos</h3>
            <Box className="space-y-2 border-primary/20 bg-primary/[0.06]">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[13px] font-semibold"><span className="flex size-7 items-center justify-center rounded-md bg-primary/15 text-primary"><Sparkles className="size-3.5" /></span>Advantage+ Posicionamentos<InfoTip text="Ligado: a Meta escolhe onde o anúncio rende mais. Desligado: você escolhe as plataformas." /></span>
                <Switch on={auto} label="Posicionamentos Advantage+" onChange={(v) => edit({ platforms: v ? [] : ["facebook", "instagram"] })} />
              </div>
              {!auto && (
                <div className="flex flex-wrap gap-4">
                  {PLATAFORMAS.map(([v, l]) => (
                    <label key={v} className="flex items-center gap-1.5 text-[13px]">
                      <input type="checkbox" checked={t.platforms.includes(v)} onChange={(e) => { const p = e.target.checked ? [...t.platforms, v] : t.platforms.filter((x) => x !== v); if (p.length) edit({ platforms: p }); }} /> {l}
                    </label>
                  ))}
                </div>
              )}
            </Box>
            <Box className="space-y-2.5">
              <div className="space-y-1.5">
                <Lbl>Dispositivos</Lbl>
                <div className="flex flex-wrap gap-4">
                  {([["mobile", "Dispositivos Móveis", Smartphone], ["desktop", "Desktop", Monitor]] as const).map(([v, l, Icon]) => (
                    <label key={v} className="flex items-center gap-1.5 text-[13px]">
                      <input type="checkbox" disabled={!!soCelular && v === "desktop"} checked={soCelular ? v === "mobile" : devices.includes(v)} onChange={(e) => toggleDevice(v, e.target.checked)} /><Icon className="size-3.5 text-muted-foreground" />{l}
                    </label>
                  ))}
                </div>
                {soCelular && <p className="text-[11px] text-muted-foreground">Sistema móvel e Apenas Wi-Fi valem só para celular.</p>}
              </div>
              <div className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-medium">Sistema operacional móvel<InfoTip text="Restringe o anúncio a um sistema; vale só para celular." /></span>
                <div role="radiogroup" aria-label="Sistema operacional móvel" className="flex flex-wrap gap-4">
                  {([["all", "Android e iOS"], ["android", "Android"], ["ios", "iOS"]] as const).map(([v, l]) => (
                    <label key={v} className="flex items-center gap-1.5 text-[13px]"><input type="radio" name="os-movel" checked={(t.os ?? "all") === v} onChange={() => edit({ os: v })} /> {l}</label>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-white/8 pt-2.5">
                <span className="flex items-center gap-1.5 text-[13px] font-medium"><Wifi className="size-3.5 text-muted-foreground" />Apenas Wi-Fi</span>
                <Switch on={!!t.wifiOnly} label="Apenas Wi-Fi" onChange={(v) => edit({ wifiOnly: v || undefined })} />
              </div>
            </Box>
          </div>
        )}
      </section>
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


// caixa "+ Adicionar público" + recarregar; os públicos vêm de cada conta (um bloco por conta quando há mais de uma)
function AudiencePicker({ icon, title, info, field: f, accounts, lk, aud, load, patch }: { icon: LucideIcon; title: string; info: string; field: AudField; accounts: NonNullable<Draft["accounts"]>; lk: StepProps["lk"]; aud: Record<string, Found[] | string>; load: (id: string) => Promise<void>; patch: (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => void }) {
  const [open, setOpen] = useState(false);
  const semConta = !accounts.length;
  const total = accounts.reduce((n, a) => n + (a[f]?.length ?? 0), 0);
  const carregar = (todas: boolean) => { setOpen(true); for (const a of accounts) if (todas || !(a.adAccountId in aud)) void load(a.adAccountId); };
  return (
    <Box className="space-y-2">
      <BoxTitle icon={icon}>{title}<InfoTip text={info} />{total > 0 && <span className="font-normal text-muted-foreground">({total})</span>}</BoxTitle>
      <div className="flex items-center gap-1.5">
        <button type="button" disabled={semConta} title={semConta ? "Selecione uma conta no passo Campanha." : undefined} aria-expanded={open} onClick={() => (open ? setOpen(false) : carregar(false))} className={addBtn}><Plus />Adicionar público</button>
        <button type="button" aria-label="Recarregar públicos" title="Recarregar públicos" disabled={semConta} onClick={() => carregar(true)} className={cn(addBtn, "w-7 justify-center px-0")}><RefreshCw /></button>
      </div>
      {open && !semConta && (
        <ul className="space-y-2 text-sm">
          {accounts.map((a) => {
            const au = aud[a.adAccountId];
            const ids = a[f] ?? [];
            return (
              <li key={a.adAccountId} className="rounded-lg border border-white/10 p-2.5">
                {accounts.length > 1 && <div className="mb-1 text-[13px] font-medium">{lk.accounts.find((x) => x.id === a.adAccountId)?.name ?? a.adAccountId}</div>}
                {au === undefined && <span className="text-xs text-muted-foreground">Carregando…</span>}
                {typeof au === "string" && <span className="text-xs text-destructive">{au}</span>}
                {Array.isArray(au) && au.length === 0 && <span className="text-xs text-muted-foreground">Nenhum público encontrado nesta conta.</span>}
                {Array.isArray(au) && au.length > 0 && (
                  <ul className="grid max-h-32 gap-1 overflow-auto sm:grid-cols-2">
                    {au.map((x) => (
                      <li key={x.key}><label className="flex items-center gap-1.5 text-[13px]">
                        <input type="checkbox" checked={ids.includes(x.key)} onChange={(e) => patch(a.adAccountId, { [f]: e.target.checked ? [...ids, x.key] : ids.filter((i) => i !== x.key) })} /> {x.name}
                      </label></li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Box>
  );
}
