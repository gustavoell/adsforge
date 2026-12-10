"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Tooltip } from "@base-ui/react/tooltip";
import { Activity, Loader2, TriangleAlert, UsersRound, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Facebook } from "@/components/app/facebook-icon";
import { Select } from "@/components/app/select";
import { IconBan, IconBuilding, IconBulb, IconChecks, IconChevronDown, IconDeviceDesktop, IconDeviceFloppy, IconDeviceMobile, IconInfoCircle, IconLanguage, IconMapPin, IconMessageCircle, IconPlus, IconRefresh, IconSettings, IconSparkles, IconTargetArrow, IconUserMinus, IconUserPlus, IconUsers, IconWifi } from "@/components/icons/tabler";
import { Button, buttonVariants } from "@/components/ui/button";
import { buildTargeting, hasDetailedExclusions, type Geo, type TForm } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { COUNTRY_GROUPS, toForm } from "@/lib/audiences";
import { cn } from "@/lib/utils";
import { listAudiences, searchBehaviors, searchGeo, searchInterests, searchLocales, suggestDsa, type Found } from "../actions";
import type { Draft, StepProps } from "../types";
import { Box } from "./c3";
import { saveTargetingPreset } from "./preset-actions";
import { HelpIcon, blue, Bubble, Checkbox, Toggle, Chooser, TagList, Info, mini, neutral, CollapsibleSection, tabler, Title, type PickOption } from "./audience-ui";
import { field, Section } from "./ui";

// manual placements: each platform's positions in the reference's order (keys of Meta's *_positions); `true` = disabled
type Platform = "facebook" | "instagram" | "audience_network" | "messenger";
type Positions = Partial<Record<Platform, string[]>>;
const Instagram = ({ className }: { className?: string }) => <svg {...tabler} className={className}><path d="M4 8a4 4 0 0 1 4 -4h8a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h-8a4 4 0 0 1 -4 -4z" /><path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" /><path d="M16.5 7.5v.01" /></svg>;
// the reference's tabler world icon (same drawing as the "world" in ads.tsx)
const WorldIcon = ({ className }: { className?: string }) => <svg {...tabler} className={className}><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M3.6 9h16.8" /><path d="M3.6 15h16.8" /><path d="M11.5 3a17 17 0 0 0 0 18" /><path d="M12.5 3a17 17 0 0 1 0 18" /></svg>;
const PLATFORMS: { id: Platform; name: string; Icon: React.ComponentType<{ className?: string }>; sub?: string; pos: [string, string, boolean?][] }[] = [
  { id: "facebook", name: "Facebook", Icon: Facebook, pos: [["feed", "Feed"], ["profile_feed", "Feed do Perfil"], ["marketplace", "Marketplace"], ["right_hand_column", "Coluna Direita"], ["video_feeds", "Feeds de Vídeo", true], ["story", "Stories"], ["facebook_reels", "Facebook Reels"], ["instream_video", "In-stream para Reels"], ["facebook_reels_overlay", "Anúncios no Facebook Reels"], ["search", "Resultados de Pesquisa"], ["notification", "Notificações"]] },
  { id: "instagram", name: "Instagram", Icon: Instagram, pos: [["stream", "Instagram Feed"], ["profile_feed", "Feed do Perfil"], ["story", "Instagram Stories"], ["reels", "Instagram Reels"], ["profile_reels", "Reels do Perfil"], ["ig_search", "Pesquisa"]] },
  { id: "audience_network", name: "Audience Network", Icon: WorldIcon, sub: "Anúncios em apps e sites parceiros", pos: [["classic", "Nativo, Banner e Intersticial", true], ["rewarded_video", "Vídeo com Recompensa", true], ["instream_video", "Vídeos In-stream", true]] },
  { id: "messenger", name: "Messenger", Icon: IconMessageCircle, pos: [["messenger_home", "Caixa de Entrada", true], ["sponsored_messages", "Mensagens Patrocinadas", true], ["story", "Stories", true]] }, // Meta removed messenger_home and story from Messenger (OCC 2025 and v26.0)
];
const freePositions = (p: Platform) => PLATFORMS.find((x) => x.id === p)!.pos.filter((x) => !x[2]).map((x) => x[0]);
// Quick Settings: each one replaces the whole selection (the "Feed" in Stories and Reels is like the reference)
const QUICK_PRESETS: [string, Positions][] = [
  ["Selecionar Tudo", Object.fromEntries(PLATFORMS.map((p) => [p.id, freePositions(p.id)]))],
  ["Apenas Feeds", { facebook: ["feed", "profile_feed", "marketplace", "right_hand_column"], instagram: ["stream", "profile_feed"] }],
  ["Stories e Reels", { facebook: ["feed", "story", "facebook_reels", "facebook_reels_overlay"], instagram: ["story", "reels", "profile_reels"] }],
  ["Apenas Instagram", { instagram: freePositions("instagram") }],
  ["Apenas Facebook", { facebook: freePositions("facebook").filter((k) => k !== "notification") }],
];
const DEVICES = [["mobile", "Dispositivos Móveis", IconDeviceMobile], ["desktop", "Desktop", IconDeviceDesktop]] as const;
const GENDERS = [["all", "Todos"], ["1", "Masculino"], ["2", "Feminino"]] as const;
type AudField = "customAudienceIds" | "excludedAudienceIds";
const AGES = Array.from({ length: 48 }, (_, i) => i + 18); // 18 to 65, like the reference
// without text, "+ Adicionar localização" shows the popular countries; each item's subtitle carries the type
const POPULAR_COUNTRIES = [["BR", "Brazil"], ["US", "United States"], ["PT", "Portugal"], ["AR", "Argentina"], ["MX", "Mexico"]] as const;
const TYPE_LABEL: Record<string, string> = { country: "🌍 País", region: "📍 Estado/Região", city: "🏙️ Cidade" };
const TYPE_NAME: Record<Geo["type"], string> = { country: "País", region: "Estado/Região", city: "Cidade", country_group: "Continente/Grupo", neighborhood: "Bairro" };
const TYPE_ICON: Record<Geo["type"], React.ComponentType<{ className?: string }>> = { country: WorldIcon, region: IconMapPin, city: IconBuilding, country_group: WorldIcon, neighborhood: IconMapPin };
// Meta's continents and country groups (geo_locations.country_groups), in the reference's order; they sit at the top of the list without text
const isWorldwide = (g: Geo) => g.type === "country_group" && g.key === "worldwide";
// full-width button (32px) that opens the interests search; text on the left, after the + with mr-2; hover with white text and
// the background switching instantly; on focus the border doesn't change, only the ring
const wideButton = "flex h-8 w-full cursor-pointer items-center justify-start gap-1.5 rounded-[8px] border border-input bg-input/30 px-2.5 text-sm font-medium shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";
const GEO_ORDER: Record<Geo["type"], number> = { country_group: -1, country: 0, region: 1, city: 2, neighborhood: 3 };
const suggestionBadge = <span className="inline-flex items-center rounded-full border border-blue-800 bg-blue-900/40 px-2 py-0.5 text-xs font-normal text-blue-300">Sua sugestão</span>;
// subtype comes from listAudiences (LOOKALIKE = lookalike); without it everything goes into Custom Audiences
const isLookalike = (x: Found) => x.subtype === "LOOKALIKE";

// age in a 96px list; "65+" only on the maximum; the list starts at `min` (the maximum starts at the minimum); an old value below 18 stays visible
function AgeSelect({ label, value, min = 18, max = 65, plus, disabled, on }: { label: string; value: number; min?: number; max?: number; plus?: boolean; disabled?: boolean; on: (v: number) => void }) {
  const list = AGES.filter((a) => (a >= min && a <= max) || a === value);
  if (value < 18) list.unshift(value);
  return (
    <Select aria-label={label} disabled={disabled} className={`${field} w-[96px] font-medium text-foreground`} value={value} onChange={(e) => on(Number(e.target.value))}>
      {list.map((a) => <option key={a} value={a}>{plus && a === 65 ? "65+" : String(a)}</option>)}
    </Select>
  );
}

// "Usar como sugestão" row: the whole row toggles; the Switch gets no class, so the blue-600 comes from the parent's selector
function SuggestionToggle({ on, text, onChange }: { on: boolean; text: string; onChange: (v: boolean) => void }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-[10px] p-2.5 transition-colors", on ? "bg-blue-950/20" : "hover:bg-accent/50")}>
      <span className="mt-0.5 flex [&>[aria-checked=true]]:bg-blue-600"><Toggle on={on} onChange={onChange} label="Usar como sugestão" /></span>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-sm font-medium">Usar como sugestão</span>
        <span className="min-w-56 flex-1 text-xs text-muted-foreground">{text}</span>
      </span>
    </label>
  );
}

// Advantage+ tip to the left of the switch, like the reference (Bubble only opens on top)
function AdvantageTip({ children }: { children: React.ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={0} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="left" sideOffset={10} className="z-[80]">
          <Tooltip.Popup className="max-w-[280px] origin-[var(--transform-origin)] rounded-[8px] bg-foreground px-3 py-1.5 text-background transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:translate-x-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <p className="text-sm"><strong>Advantage+ Audience</strong> usa IA para expandir seu público além das configurações definidas.</p>
            <Tooltip.Arrow className="-right-1 size-2.5 rotate-45 rounded-[2px] bg-foreground" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function AudienceSections({ cfg, set, ui, setUI, lk }: StepProps) {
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
    return type === "country" || type === "region" || type === "city" || type === "country_group" || type === "neighborhood" ? { type, key, name: f.name, ...(f.country ? { country: f.country } : {}) } : null;
  };
  const addGeo = (field: "geo" | "excludedGeo") => (f: Found) => {
    const g = geoOf(f);
    const list = t[field] ?? [];
    if (!g || list.some((x) => x.key === g.key && x.type === g.type)) return;
    // like the reference: "No mundo todo" replaces the rest and any other location removes "No mundo todo"
    if (isWorldwide(g)) return edit({ [field]: [g] });
    const base = list.filter((x) => !isWorldwide(x));
    // a country containing an already chosen state/city: Meta doesn't accept both together (the reference's notice)
    const contained = g.type === "country" ? base.filter((x) => x.type !== "country" && x.country === g.key) : [];
    if (contained.length) {
      const names = contained.map((x) => x.name).join(", ");
      return void toast.warning(`${g.name} inclui ${names}, que já está no público. A Meta não aceita os dois juntos: remova ${names} antes de adicionar ${g.name}.`);
    }
    // group together with a country: Meta adds both (the reference's notice)
    const group = g.type === "country_group" ? g : g.type === "country" ? base.find((x) => x.type === "country_group") : undefined;
    const country = g.type === "country" ? g : g.type === "country_group" ? base.find((x) => x.type === "country") : undefined;
    if (group && country) toast.info(`Agora o público tem ${group.name} e também ${country.name}. Remova o que não quiser.`);
    edit({ [field]: [...base, g] });
  };
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });

  // each account's custom audiences, loaded on demand
  const [aud, setAud] = useState<Record<string, Found[] | string>>({});
  const loadAudiences = async (id: string) => {
    const r = await listAudiences(id);
    setAud((x) => ({ ...x, [id]: r.ok ? r.results : r.error }));
  };

  // the account's full language list, requested when the step mounts (and when the account changes) so it's ready on open;
  // without it (failure), the list keeps searching on Meta with 2+ letters
  const [accountLocales, setAccountLocales] = useState<Record<string, Found[]>>({});
  useEffect(() => {
    if (first) searchLocales(first, "").then((r) => { if (r.ok) setAccountLocales((x) => ({ ...x, [first]: r.results })); }, () => {});
  }, [first]);
  const allLocales = accountLocales[first];

  // EU (DSA): Meta's suggestion fills the advertiser by itself if empty; one value counts as beneficiary and payer
  const eu = targetsEU(cfg.targeting);
  const dsa = cfg.dsa ?? { beneficiary: "", payor: "" };
  const setDsa = (v: string) => set({ dsa: { beneficiary: v, payor: v } });
  const [dsaSug, setDsaSug] = useState<{ account: string; value?: string; error?: string } | null>(null);
  const fillDsa = useEffectEvent((v: string) => { if (!cfg.dsa?.beneficiary?.trim()) setDsa(v); });
  useEffect(() => {
    if (!eu || !first || dsaSug?.account === first) return;
    let alive = true;
    suggestDsa(first).then(
      (r) => {
        if (!alive) return;
        setDsaSug(r.ok ? { account: first, value: r.value } : { account: first, error: r.error });
        if (r.ok) fillDsa(r.value);
      },
      () => alive && setDsaSug({ account: first, error: "Falha ao buscar a sugestão da Meta; preencha à mão." }),
    );
    return () => { alive = false; };
  }, [eu, first, dsaSug?.account]);

  // `positions` present = manual (even empty, which shows the error); absent with `platforms` = old draft, with all their free positions
  const positions = t.positions;
  const auto = !positions && t.platforms.length === 0;
  const selectedOf = (p: Platform) => (positions ? positions[p] ?? [] : t.platforms.includes(p) ? freePositions(p) : []);
  // just switched off (nothing touched yet): the 4 cards start blue, like the reference; afterwards only those with a checked position stay blue
  const untouched = !!positions && !Object.keys(positions).length;
  const setPositions = (v: Positions) => edit({ platforms: PLATFORMS.map((p) => p.id).filter((p) => v[p]?.length), positions: v });
  const devices = t.devices?.length ? t.devices : (["mobile", "desktop"] as const);
  const toggleDevice = (d: "mobile" | "desktop", on: boolean) => {
    const next = on ? [...new Set([...devices, d])] : devices.filter((x) => x !== d);
    if (next.length) edit({ devices: next.length === 2 ? undefined : [...next] }); // the last one can't be unchecked, like the reference
  };

  // groups, then countries, states and cities, like the reference; the group's globe stays white (blue chip)
  const geoItems = (l: Geo[], excluded?: boolean) => [...l].sort((a, b) => GEO_ORDER[a.type] - GEO_ORDER[b.type]).map((g) => { const I = excluded ? IconBan : TYPE_ICON[g.type]; return { k: g.type + g.key, l: g.name, icon: <I className={cn("mr-1 size-3 shrink-0", !excluded && g.type !== "country_group" && "text-muted-foreground")} /> }; });
  const exGeo = t.excludedGeo ?? [];
  const behaviors = t.behaviors ?? [];
  const locales = t.locales ?? [];
  const [exGeoOpen, setExGeoOpen] = useState(false);
  const [advOpen, setAdvOpen] = useState(true);
  // "Limitar ainda mais o alcance" (only with Advantage+): a single list, with age and gender as suggestion or limit
  const [narrow, setNarrow] = useState(false);
  const [genderSuggested, setGenderSuggested] = useState(true);
  const suggestedMin = Math.max(18, t.ageRange?.[0] ?? t.ageMin);
  const suggestedMax = Math.max(suggestedMin, t.ageRange?.[1] ?? t.ageMax);
  const ageSuggested = !!t.ageRange; // without a suggested range the age is a limit: minimum up to 25 and maximum 65+
  const audProps = { accounts, lk, aud, load: loadAudiences, patch: patchAcc };

  // like the reference: switching on moves the chosen range to the Suggested Age Range; switching off brings the suggested one back as minimum/maximum
  const withoutAdvantage: Partial<TForm> = { advantage: false, ageMin: t.ageRange?.[0] ?? t.ageMin, ageMax: t.ageRange?.[1] ?? t.ageMax, ageRange: undefined };
  // with Advantage+ Meta shows the ad to both genders: locking a gender only by switching Advantage+ off (like the reference)
  const lockGender = (gender: TForm["gender"]) => {
    const hasRange = !!t.ageRange && (t.ageRange[0] > t.ageMin || t.ageRange[1] < 65);
    edit({ ...withoutAdvantage, gender });
    setGenderSuggested(true);
    toast.warning("Desligamos o Advantage+", { duration: 10_000, description: `Com ele ligado, a Meta mostra o anúncio para homens e mulheres, mesmo se você escolher só um gênero. Para travar o gênero, ele precisa ficar desligado. Sem ele, cada conjunto aceita no máximo 50 anúncios${hasRange ? ", e a faixa de idade sugerida sai: vale a idade que você escolheu." : "."}` });
  };

  // interests search (340px) with the Interesses | Comportamentos tabs; switching tabs clears the search (the Chooser's resetKey)
  const [tab, setTab] = useState<"interesses" | "comportamentos">("interesses");
  const tabs = (
    <div role="tablist" aria-label="Tipo de segmentação" className="flex border-b border-border">
      {([["interesses", "Interesses", "border-primary text-primary"], ["comportamentos", "Comportamentos", "border-purple-500 text-purple-600"]] as const).map(([v, l, active]) => (
        <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={cn("h-[34px] flex-1 border-b-2 text-xs font-medium transition-colors", tab === v ? active : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</button>
      ))}
    </div>
  );
  // the tab decides whether it goes to interests or behaviors
  const targetingChooser = () => {
    const isBehavior = tab === "comportamentos";
    const listField = isBehavior ? "behaviors" : "interests";
    const list = t[listField] ?? [];
    return {
      header: tabs, resetKey: tab, width: 340, searchPlaceholder: isBehavior ? "Buscar comportamentos..." : "Buscar interesses...", resultsLabel: isBehavior ? "Comportamentos" : "Interesses", bold: true,
      run: (q: string) => (isBehavior ? searchBehaviors : searchInterests)(first, q),
      toOption: (f: Found): PickOption => ({ value: f.key, label: f.name, sub: f.detail, on: list.some((i) => i.id === f.key), f }),
      onPick: (o: PickOption) => { if (o.f && !list.some((i) => i.id === o.f!.key)) edit({ [listField]: [...list, { id: o.f.key, name: o.f.name }] }); },
    };
  };
  const interestIcon = <IconBulb className="size-3 shrink-0" />, behaviorIcon = <Activity className="size-3 shrink-0" />;

  const locationsBox = (
    <Box className={cn("space-y-2", neutral)}>
      <Title icon={WorldIcon}>Localizações<Info help label="Localizações" text="Busque países, estados ou cidades. Digite pelo menos 2 caracteres para buscar." /></Title>
      <div className="flex flex-wrap gap-2">
        <TagList className="contents" tone="grupo" items={geoItems(t.geo.filter((g) => g.type === "country_group"))} onRemove={(k) => edit({ geo: t.geo.filter((g) => g.type + g.key !== k) })} />
        <TagList className="contents" items={geoItems(t.geo.filter((g) => g.type !== "country_group"))} onRemove={(k) => edit({ geo: t.geo.filter((g) => g.type + g.key !== k) })} />
        <LocationChooser list={t.geo} first={first} onPick={addGeo("geo")} className={cn(mini, "border-dashed text-primary")}><IconPlus />Adicionar localização</LocationChooser>
      </div>
      {t.geo.length > 0 && (t.geo.every(isWorldwide)
        ? <p className="flex items-center gap-1 text-xs text-primary"><WorldIcon className="size-3" />Alcançando o mundo todo</p>
        : <p className="text-xs text-muted-foreground"><WorldIcon className="inline size-3" /> País • <IconMapPin className="inline size-3" /> Estado • <IconBuilding className="inline size-3" /> Cidade</p>)}
    </Box>
  );
  const ageBox = (
    <Box className={cn("space-y-2", neutral)}>
      <Title icon={IconUsers}>Faixa Etária</Title>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-2"><span className="w-12 text-xs font-medium text-muted-foreground">Mínima</span><AgeSelect label="Idade mínima" value={t.ageMin} max={t.advantage ? 25 : 65} on={(v) => edit({ ageMin: v, ...(t.ageMax < v ? { ageMax: v } : {}), ...(t.advantage && t.ageRange && t.ageRange[0] < v ? { ageRange: [v, Math.max(v, t.ageRange[1])] as [number, number] } : {}) })} /></span>
        {/* without Advantage+ the maximum is a real limit: it stays here in Controls, not in Suggestions */}
        {!t.advantage && (
          <>
            <span className="text-muted-foreground">—</span>
            <span className="flex items-center gap-2"><span className="w-12 text-xs font-medium text-muted-foreground">Máxima</span><AgeSelect plus label="Idade máxima" value={t.ageMax} min={t.ageMin} on={(v) => edit({ ageMax: v, ...(v < t.ageMin ? { ageMin: v } : {}) })} /></span>
          </>
        )}
      </div>
    </Box>
  );
  const genderButtons = (pick: (v: TForm["gender"]) => void) => (
    <div role="radiogroup" aria-label="Gênero" className="flex gap-2">
      {GENDERS.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={t.gender === v} onClick={() => pick(v)} className={cn("min-h-8 min-w-0 flex-1 cursor-pointer whitespace-normal rounded-[8px] px-3 py-1.5 text-sm font-medium leading-tight outline-none transition-all duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50", t.gender === v ? "bg-primary text-white shadow-sm hover:bg-primary/90" : "border border-input bg-input/30 shadow-xs hover:bg-input/50")}>{l}</button>
      ))}
    </div>
  );
  const genderBox = (tone: string) => (
    <Box className={cn("space-y-2", tone)}>
      <Title icon={IconUsers}>Gênero</Title>
      {genderButtons((v) => edit({ gender: v }))}
    </Box>
  );
  const localesBox = (withTip: boolean) => {
    const op = (f: Found): PickOption => ({ value: f.key, label: f.name, on: locales.some((l) => String(l.id) === f.key), f });
    return (
      <Box className={cn("space-y-2", neutral)}>
        <Title icon={IconLanguage}>Idiomas{withTip && <Info span text="Selecione idiomas específicos para atingir usuários que usam o Facebook nesses idiomas. Deixe vazio para todos os idiomas." />}</Title>
        <div className="flex flex-wrap gap-2">
          <TagList className="contents" items={locales.map((l) => ({ k: String(l.id), l: l.name }))} onRemove={(k) => edit({ locales: locales.filter((l) => String(l.id) !== k) })} />
          <Chooser label="Adicionar idioma" className={cn(mini, "border-dashed text-primary")} width={280} searchPlaceholder="Buscar idioma..." emptyText="Nenhum idioma encontrado."
            {...(allLocales?.length ? { groups: [{ items: allLocales.map(op) }] } : { run: (q: string) => searchLocales(first, q), toOption: op })}
            onPick={(o) => !locales.some((l) => String(l.id) === o.value) && edit({ locales: [...locales, { id: Number(o.value), name: o.label }] })}>
            <IconPlus />Adicionar
          </Chooser>
        </div>
      </Box>
    );
  };
  const advertiserBox = eu && (
    <div className="space-y-3 rounded-[10px] border border-warning/30 bg-warning/10 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <TriangleAlert className="size-4 shrink-0 text-warning" />
        <span className="text-[14px] font-medium">Anunciante (obrigatório pra anúncios na Europa)</span>
        <Info help label="Anunciante" text="O Facebook exige saber quem está anunciando sempre que o público inclui a Europa. Coloque o nome real da pessoa ou marca. Esse valor vai como beneficiário e pagador no anúncio (Digital Services Act)." />
        {!!dsaSug?.value && dsa.beneficiary === dsaSug.value && <span className="ml-auto rounded-full border border-warning/40 bg-background px-2 py-0.5 text-[10px] font-normal text-warning">preenchido automaticamente</span>}
      </div>
      {dsaSug?.value && (
        <Select aria-label="Sugestão da Meta para o anunciante" className={`${field} w-full`} value={dsa.beneficiary} onChange={(e) => setDsa(e.target.value)}>
          <option value="">Escolha um nome que o Facebook já conhece desta conta</option>
          <option value={dsaSug.value}><span className="flex items-center gap-2">{dsaSug.value}<span className="rounded-full border border-warning/40 bg-background px-2 py-0.5 text-[10px] font-normal text-warning">recomendado</span></span></option>
        </Select>
      )}
      <input maxLength={100} aria-label="Anunciante" placeholder="Digite o nome da empresa, marca ou pessoa anunciante" className={`${field} w-full`} value={dsa.beneficiary} onChange={(e) => setDsa(e.target.value)} />
      {!dsa.beneficiary.trim() && <p className="text-xs text-warning">Sem esse nome, o Facebook rejeita o conjunto de anúncios com erro &quot;Nenhum anunciante indicado&quot;.</p>}
      {dsaSug?.error && <p className="text-xs text-muted-foreground">{dsaSug.error}</p>}
    </div>
  );
  // the button becomes the "Excluir Localizações" box with the search already open; Escape without picking goes back to the button
  const excludeLocationsBox = (withTip: boolean) => exGeoOpen || exGeo.length > 0 ? (
    <div className="space-y-2 rounded-[10px] bg-destructive/5 p-3">
      <Title icon={IconBan} iconClassName="text-destructive">Excluir Localizações{withTip && <Info help label="Excluir Localizações" text="Exclua países, estados ou cidades onde você NÃO quer exibir seus anúncios." />}</Title>
      <div className="flex flex-wrap gap-2">
        {/* removing the last exclusion hides the box and brings the button back */}
        <TagList className="contents" tone="exclusaoLocal" prefix="Remover exclusão de" items={geoItems(exGeo, true)} onRemove={(k) => { const rest = exGeo.filter((g) => g.type + g.key !== k); edit({ excludedGeo: rest }); if (!rest.length) setExGeoOpen(false); }} />
        <LocationChooser exclude list={exGeo} first={first} defaultOpen={!exGeo.length} onPick={addGeo("excludedGeo")} onClose={(picked) => { if (!picked && !exGeo.length) setExGeoOpen(false); }} className={cn(mini, "h-6 text-destructive")}><IconPlus />Excluir localização</LocationChooser>
      </div>
    </div>
  ) : (
    <div><button type="button" onClick={() => setExGeoOpen(true)} className={cn(mini, "text-destructive")}><IconBan />Excluir localização</button></div>
  );
  const interestsBox = (tone: string) => (
    <Box className={cn("space-y-2", tone)}>
      {(t.interests.length > 0 || behaviors.length > 0) && (
        <div className="flex flex-wrap gap-2">
          <TagList className="contents" tone="azul" items={t.interests.map((i) => ({ k: i.id, l: i.name, icon: interestIcon }))} onRemove={(k) => edit({ interests: t.interests.filter((i) => i.id !== k) })} />
          <TagList className="contents" tone="roxo" items={behaviors.map((i) => ({ k: i.id, l: i.name, icon: behaviorIcon }))} onRemove={(k) => edit({ behaviors: behaviors.filter((i) => i.id !== k) })} />
        </div>
      )}
      <Chooser {...targetingChooser()} className={wideButton}><IconPlus className="mr-2 size-4" />Adicionar interesse ou comportamento</Chooser>
    </Box>
  );
  // draft or old saved audience with detailed exclusions: buildTargeting and expand discard them; dismissing also removes them from the saved targeting
  const dismissExclusions = () => {
    setUI({ tform: { ...t, excludedInterests: undefined, excludedBehaviors: undefined } });
    if (cfg.targeting && "exclusions" in cfg.targeting) { const rest = { ...cfg.targeting }; delete rest.exclusions; set({ targeting: rest }); }
  };
  const deprecatedExclusionsNotice = hasDetailedExclusions(t) && (
    <p role="status" className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
      <span className="flex-1">Exclusões de interesses e comportamentos foram descontinuadas pela Meta e serão ignoradas.</span>
      <button type="button" aria-label="Dispensar aviso" onClick={dismissExclusions} className="shrink-0 hover:text-foreground"><X className="size-3.5" /></button>
    </p>
  );
  const includeInfo = "Com o Advantage+ ligado, a Meta usa estes públicos como sugestão e também alcança pessoas fora deles quando for provável melhorar a performance.";

  // "Limitar ainda mais" mode: the blue box with "Sua sugestão" turns neutral when the switch goes off (age/gender become limits)
  const ageLimitBox = (
    <Box className={cn("space-y-3", ageSuggested ? blue : neutral)}>
      <Title icon={IconUsers}>Faixa Etária{ageSuggested && suggestionBadge}</Title>
      <div className="flex items-center gap-2">
        {ageSuggested
          ? <AgeSelect label="Idade sugerida mínima" value={suggestedMin} min={t.ageMin} on={(v) => edit({ ageRange: [v, Math.max(suggestedMax, v)] })} />
          : <AgeSelect label="Idade mínima" value={t.ageMin} max={25} on={(v) => edit({ ageMin: v })} />}
        <span className="text-sm text-muted-foreground">-</span>
        <AgeSelect plus disabled={!ageSuggested} label="Idade sugerida máxima" value={ageSuggested ? suggestedMax : 65} min={ageSuggested ? suggestedMin : 65} on={(v) => edit({ ageRange: [Math.min(suggestedMin, v), v] })} />
      </div>
      <SuggestionToggle on={ageSuggested} text="Também alcançamos pessoas fora da sua faixa etária quando for provável melhorar a performance." onChange={(v) => edit({ ageRange: v ? [t.ageMin, 65] : undefined })} />
    </Box>
  );
  const genderLimitBox = (
    <Box className={cn("space-y-3", genderSuggested ? blue : neutral)}>
      <Title icon={IconUsers}>Gênero{genderSuggested && suggestionBadge}</Title>
      {genderButtons((v) => (!genderSuggested && v !== "all" ? lockGender(v) : edit({ gender: v })))}
      <SuggestionToggle on={genderSuggested} text="Também alcançamos pessoas fora do gênero selecionado quando for provável melhorar a performance." onChange={(v) => (v || t.gender === "all" ? setGenderSuggested(v) : lockGender(t.gender))} />
    </Box>
  );

  return (
    <>
      {/* like the reference, the audience card has p-4 and 12px between the header and the content.
          shortcut: mb-3 targets Section's 1st div; if Section changes, replace it with a header prop */}
      <Section title="Público-Alvo" icon={IconTargetArrow} iconClassName="size-5" className="pb-4 pt-4 [&>div:first-child]:mb-3"
        right={
          <AdvantageTip>
            <label className="flex cursor-pointer items-center gap-2">
              <Toggle green on={t.advantage} onChange={(v) => edit(v ? { advantage: true, ageRange: [t.ageMin, t.ageMax], ageMin: Math.min(t.ageMin, 25), ageMax: 65 } : withoutAdvantage)} label="Advantage+ público" />
              <span className={cn("flex items-center gap-1 text-sm font-medium", t.advantage ? "text-success" : "text-muted-foreground")}><IconSparkles className="size-4" />Advantage+</span>
            </label>
          </AdvantageTip>
        }>
        <div className="flex items-center gap-2">
          <Select aria-label="Usar um público salvo" className={`${field} min-w-0 flex-1 text-muted-foreground`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ targeting: p.data }); setUI({ tform: toForm(p.data), customTargeting: p.name }); } }}>
            <option value="" className="text-muted-foreground">Usar um público salvo</option>
            {lk.presets.filter((p) => p.kind === "targeting").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <SavePresetButton getData={() => cfg.targeting ?? buildTargeting(t)} />
        </div>
        <div className="h-px bg-border" />
        {ui.customTargeting && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">Usando o público “{ui.customTargeting}”. Alterar qualquer campo abaixo substitui a segmentação dele.</p>}

        {t.advantage && narrow ? (
          <>
            <div className="space-y-4">
              {locationsBox}
              {advertiserBox}
              {excludeLocationsBox(false)}
              {ageLimitBox}
              {genderLimitBox}
              <AudiencePicker {...audProps} tone={neutral} icon={IconUserPlus} title="Incluir Públicos Personalizados" info={includeInfo} field="customAudienceIds" />
              <AudiencePicker {...audProps} tone={neutral} icon={IconUserMinus} title="Excluir Públicos Personalizados" field="excludedAudienceIds" />
              {interestsBox(neutral)}
              {deprecatedExclusionsNotice}
              {localesBox(false)}
            </div>
            <button type="button" onClick={() => setNarrow(false)} className={cn(wideButton, "justify-center text-primary")}><IconSparkles className="mr-2 size-3.5" />Mudar para configuração recomendada</button>
          </>
        ) : (
          <>
            {/* with Advantage+ off, gender, languages and included audiences become limits (Controls), like the reference */}
            <CollapsibleSection icon={IconSettings} iconClassName="text-white/70" title="Controles" info={t.advantage ? "Configurações obrigatórias. Mesmo com Advantage+ ativo, não alcançaremos pessoas fora dessas configurações." : "Configurações obrigatórias. O público será limitado exatamente a essas configurações."}>
              {locationsBox}
              {advertiserBox}
              {excludeLocationsBox(true)}
              {t.advantage ? (
                <div className="grid gap-3 sm:grid-cols-2">{ageBox}{localesBox(true)}</div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">{ageBox}{genderBox(neutral)}</div>
                  {localesBox(true)}
                  <AudiencePicker {...audProps} tone={neutral} icon={IconUserPlus} title="Incluir Públicos Personalizados" info="Inclua públicos personalizados específicos para que seus anúncios sejam exibidos para as pessoas nesses públicos." field="customAudienceIds" />
                </>
              )}
              <AudiencePicker {...audProps} tone={neutral} icon={IconUserMinus} title="Excluir Públicos Personalizados" info="Exclua públicos personalizados específicos (ex: compradores, leads) para não mostrar anúncios para eles." field="excludedAudienceIds" />
            </CollapsibleSection>

            <div className="py-1"><div className="h-px bg-border" /></div>

            <CollapsibleSection icon={IconBulb} iconClassName="text-blue-500" title="Sugestões de Público" infoClassName="max-w-[280px]" className={t.advantage ? undefined : "space-y-2"} info="Adicione interesses para orientar a IA do Meta. Com Advantage+ ativo, o sistema priorizará esses interesses antes de expandir para outros públicos.">
              {t.advantage && (
                <>
                  <AudiencePicker {...audProps} tone={blue} icon={IconUserPlus} title="Incluir Públicos Personalizados" info={includeInfo} field="customAudienceIds" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Box className={cn("space-y-2", blue)}>
                      <Title icon={IconUsers}>Faixa Etária Sugerida</Title>
                      <span className="flex items-center gap-2">
                        <AgeSelect label="Idade sugerida mínima" value={suggestedMin} min={t.ageMin} on={(v) => edit({ ageRange: [v, Math.max(suggestedMax, v)] })} />
                        <span className="text-sm text-muted-foreground">-</span>
                        <AgeSelect plus label="Idade sugerida máxima" value={suggestedMax} min={suggestedMin} on={(v) => edit({ ageRange: [Math.min(suggestedMin, v), v] })} />
                      </span>
                    </Box>
                    {genderBox(blue)}
                  </div>
                </>
              )}
              {interestsBox(blue)}
              {deprecatedExclusionsNotice}
            </CollapsibleSection>

            {t.advantage && (
              <button type="button" onClick={() => setNarrow(true)} className="flex w-full cursor-pointer items-center gap-2 rounded-[10px] border border-dashed border-primary/30 p-3 text-sm text-primary transition-colors hover:border-primary/50 hover:bg-primary/5">
                <IconSettings className="size-4" /><span className="font-medium">Limitar ainda mais o alcance dos seus anúncios</span>
              </button>
            )}
          </>
        )}
      </Section>

      <section className="rounded-[14px] border border-border bg-card">
        <button type="button" aria-expanded={advOpen} onClick={() => setAdvOpen(!advOpen)} className="flex h-[52px] w-full cursor-pointer items-start justify-between gap-3 px-4 pt-2.5 text-left text-[16px] font-semibold leading-6">
          <span className="flex items-center">
            Configurações Avançadas do Conjunto
            {t.os && t.os !== "all" && <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium"><IconDeviceMobile className="size-3" />{t.os === "ios" ? "iOS" : "Android"}</span>}
          </span>
          <IconChevronDown className={cn("mt-1 size-4 shrink-0 transition-transform duration-150", advOpen && "rotate-180")} />
        </button>
        {advOpen && (
          <div className="space-y-4 px-4 pb-4">
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><IconSparkles className="size-4 text-primary" />Posicionamentos</h3>
              <div className="rounded-[10px] border border-border bg-linear-to-r from-primary/5 to-primary/10 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-3 text-sm font-medium"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><IconSparkles className="size-5" /></span><span className="flex items-center">Advantage+ Posicionamentos<Info help label="Advantage+ Posicionamentos" text="Meta otimiza automaticamente onde seus anúncios aparecem" /></span></span>
                  {/* switching off starts with nothing checked, like the reference */}
                  <Toggle on={auto} label="Posicionamentos Advantage+" onChange={(v) => edit({ platforms: [], positions: v ? undefined : {} })} />
                </div>
              </div>
            </div>
            {!auto && (
              <div className="space-y-2">
                <span className="block text-xs font-medium text-muted-foreground">Configurações Rápidas</span>
                <div className="flex flex-wrap gap-2">
                  {QUICK_PRESETS.map(([l, v], i) => <Button key={l} type="button" variant="outline" className="h-8 text-xs has-[>svg]:px-2.5" onClick={() => setPositions(v)}>{i === 0 && <IconChecks className="mr-1 size-3.5" />}{l}</Button>)}
                </div>
              </div>
            )}
            {/* mobile OS and Wi-Fi don't touch Desktop: buildTargeting already sends mobile only in these cases */}
            <div className="space-y-3 rounded-[10px] bg-accent/30 p-3">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-muted-foreground">Dispositivos</span>
                <div className="flex flex-wrap gap-4">
                  {DEVICES.map(([v, l, Icon]) => (
                    <label key={v} className="flex cursor-pointer items-center gap-2">
                      <Checkbox checked={devices.includes(v)} onChange={(on) => toggleDevice(v, on)} /><span className="flex items-center gap-1.5 text-sm"><Icon className="size-4" />{l}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">Sistema operacional móvel<Info help label="Sistema operacional móvel" text="Limita a entrega ao sistema escolhido. O padrão exibe em ambos." /></span>
                <div role="radiogroup" aria-label="Sistema operacional móvel" className="flex flex-wrap gap-4">
                  {([["all", "Android e iOS"], ["android", "Android"], ["ios", "iOS"]] as const).map(([v, l]) => {
                    const on = (t.os ?? "all") === v;
                    return (
                      <label key={v} className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                        <input type="radio" name="os-movel" className="peer sr-only" checked={on} onChange={() => edit({ os: v })} />
                        {/* the reference's radio: the border stays gray when checked, only the dot turns blue */}
                        <span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30 shadow-xs transition-[box-shadow] peer-focus-visible:border-ring peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50">{on && <span className="size-2 rounded-full bg-primary" />}</span>
                        {l}
                      </label>
                    );
                  })}
                </div>
              </div>
              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-accent pt-2">
                <span className="flex items-center gap-2 text-sm font-medium"><IconWifi className="size-4 text-muted-foreground" />Apenas Wi-Fi</span>
                <Toggle on={!!t.wifiOnly} label="Apenas Wi-Fi" onChange={(v) => edit({ wifiOnly: v || undefined })} />
              </label>
            </div>
            {!auto && (
              <div className="animate-in slide-in-from-top-2 space-y-2 duration-200">
                <span className="block text-xs font-medium text-muted-foreground">Plataformas</span>
                <div className="space-y-2">
                  {PLATFORMS.map((p) => <PlatformCard key={p.id} p={p} active={untouched || selectedOf(p.id).length > 0} selected={selectedOf(p.id)} onChange={(v) => setPositions({ ...Object.fromEntries(PLATFORMS.map((x) => [x.id, selectedOf(x.id)])), [p.id]: v })} />)}
                </div>
              </div>
            )}
            {!auto && !PLATFORMS.some((p) => selectedOf(p.id).length) && (
              <div role="alert" className="flex items-start gap-2 rounded-[10px] border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <IconInfoCircle className="mt-0.5 size-4 shrink-0" />
                <div><p className="font-semibold">Posicionamentos inválidos:</p><p className="mt-0.5">Selecione pelo menos um posicionamento válido</p></div>
              </div>
            )}
            {t.wifiOnly && <div className="flex flex-wrap items-center gap-1.5 px-1"><span className="rounded-full border border-transparent bg-destructive px-2 py-0.5 text-[11px] text-white">Apenas Wi-Fi</span></div>}
          </div>
        )}
      </section>
    </>
  );
}

// a platform's card (starts open; closing unmounts the body): blue when `active`, n/total badge on the right (red, more
// dimmed at 0), "Selecionar Tudo" (becomes "Desmarcar Tudo" only with all checked, including the disabled ones) and the positions in 2 columns
function PlatformCard({ p, active, selected, onChange }: { p: (typeof PLATFORMS)[number]; active: boolean; selected: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(true);
  const free = freePositions(p.id);
  const allChecked = p.pos.every(([k]) => selected.includes(k));
  return (
    <div className={cn("overflow-hidden rounded-[10px] border transition-colors", active ? "border-primary/50 bg-primary/5" : "border-border")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center justify-between gap-2 p-3 text-left outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50">
        <span className="flex min-w-0 items-center gap-2">
          <p.Icon className="size-4 shrink-0" />
          <span className="flex items-center text-sm font-medium">
            {p.name}
            {/* span, not button: it sits inside the header button; the tip text goes in sr-only for screen readers */}
            {p.sub && <Bubble wide offset={16} text={p.sub}><span className="ml-1 inline-flex size-6 shrink-0 cursor-help items-center justify-center text-muted-foreground"><HelpIcon className="size-3.5" /><span className="sr-only">{p.sub}</span></span></Bubble>}
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span className={cn("inline-flex shrink-0 items-center rounded-full border border-transparent px-2 py-0.5 text-xs font-medium text-white", selected.length ? "bg-destructive" : "bg-destructive/60")}>{selected.length}/{p.pos.length}</span>
          <IconChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div className="border-t bg-background/50 px-3 pb-3 pt-1">
          <label className="mb-2 flex cursor-pointer items-center gap-2 rounded-[4px] border-b p-2 hover:bg-accent">
            <Checkbox checked={allChecked} onChange={() => onChange(allChecked ? [] : free)} /><span className="text-xs font-semibold">{allChecked ? "Desmarcar Tudo" : "Selecionar Tudo"}</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {p.pos.map(([k, l, off]) => {
              const row = (
                <label key={k} className={cn("flex h-10 items-center gap-2 rounded-[4px] p-2", off ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-accent")}>
                  <Checkbox disabled={off} checked={selected.includes(k)} onChange={(on) => onChange(on ? [...selected, k] : selected.filter((x) => x !== k))} />
                  <span className="block"><span className={cn("text-xs font-medium", off && "text-muted-foreground")}>{l}</span></span>
                </label>
              );
              return off ? <Bubble key={k} text="A Meta não aceita este posicionamento">{row}</Bubble> : row;
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// "+ Adicionar localização" (350px): popular countries without text; with 2+ letters it searches on Meta. On exclusion the type comes with an icon, no emoji
function LocationChooser({ list, first, exclude, onPick, children, ...p }: { list: Geo[]; first: string; exclude?: boolean; onPick: (f: Found) => void; children: React.ReactNode; className: string; defaultOpen?: boolean; onClose?: (picked: boolean) => void }) {
  const op = (f: Found): PickOption => {
    const geoType = f.key.split(":")[0] as Geo["type"];
    const I = TYPE_ICON[geoType];
    const sub = geoType === "country_group" ? <><WorldIcon className="mr-1 inline size-3" />{TYPE_NAME[geoType]}</> : exclude && I ? <><I className="inline size-3" /> {TYPE_NAME[geoType]}</> : TYPE_LABEL[geoType] ?? f.detail;
    return { value: f.key, label: f.title ?? f.name, sub, on: list.some((g) => `${g.type}:${g.key}` === f.key), f };
  };
  const popular = { label: "Países populares", items: POPULAR_COUNTRIES.map(([k, name]) => op({ key: `country:${k}`, name })) };
  return (
    <Chooser {...p} width={350} searchPlaceholder="Buscar país, estado, cidade..." resultsLabel="Resultados" run={(q) => searchGeo(first, q)} toOption={op}
      groups={exclude ? [popular] : [{ label: "Regiões e Grupos", items: COUNTRY_GROUPS.map(([k, name]) => op({ key: `country_group:${k}`, name })) }, popular]} emptyText="Nenhuma localização encontrada."
      onPick={(o) => o.f && onPick(o.f)}>
      {children}
    </Chooser>
  );
}

// the reference's "Salvar preset": 512px dialog with the name; saves the current targeting as a saved audience
function SavePresetButton({ getData }: { getData: () => Record<string, unknown> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation(); // the submit doesn't bubble through the portal up to the wizard's form
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    const r = await saveTargetingPreset({ name, data: getData() });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    toast.success("Preset salvo");
  }
  return (
    <>
      <Button type="button" variant="outline" size="icon" title="Salvar preset" aria-label="Salvar preset" onClick={() => { setName(""); setError(null); setOpen(true); }}><IconDeviceFloppy /></Button>
      <Dialog.Root open={open} onOpenChange={(o) => { if (!busy) setOpen(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          {/* left 50vw: center of the whole window, like the reference (Base UI leaves scrollbar-gutter on html) */}
          <Dialog.Popup initialFocus={nameRef} className="fixed left-[50vw] top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <form onSubmit={save} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2 pr-6">
                <Dialog.Title className="text-lg font-semibold leading-none">Salvar Preset de Segmentação</Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">Salve a segmentação atual para reutilizar em futuras campanhas.</Dialog.Description>
              </div>
              <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Nome do preset..." aria-label="Nome do preset" className={cn(field, "w-full")} />
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Dialog.Close disabled={busy} className={cn(buttonVariants({ variant: "outline" }), "px-4")}>Cancelar</Dialog.Close>
                <Button type="submit" className="border-0 px-4" disabled={!name.trim() || busy}>{busy && <Loader2 className="animate-spin" />}Salvar</Button>
              </div>
            </form>
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

// "+ Adicionar público" (360px) + refresh; the audiences come from each account (with more than one, the account name becomes the group).
// Like the reference: the chips sit on a row above the buttons, the list stays open when picking and the chosen one is dimmed;
// custom and lookalike in separate groups, with the size below the name
function AudiencePicker({ icon, title, info, tone, field: f, accounts, lk, aud, load, patch }: { icon: React.ComponentType<{ className?: string }>; title: string; info?: string; tone: string; field: AudField; accounts: NonNullable<Draft["accounts"]>; lk: StepProps["lk"]; aud: Record<string, Found[] | string>; load: (id: string) => Promise<void>; patch: (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => void }) {
  const noAccount = !accounts.length;
  const nameOf = (acc: string, id: string) => { const au = aud[acc]; return (Array.isArray(au) ? au.find((x) => x.key === id)?.name : undefined) ?? id; };
  const tags = accounts.flatMap((a) => (a[f] ?? []).map((id) => ({ k: `${a.adAccountId}|${id}`, l: nameOf(a.adAccountId, id), icon: <IconUsers className="size-3.5 shrink-0 text-violet-500" /> })));
  const loadAll = (allChecked: boolean) => { for (const a of accounts) if (allChecked || !(a.adAccountId in aud)) void load(a.adAccountId); };
  const toggle = (k: string) => {
    const [acc, id] = k.split("|");
    const ids = accounts.find((a) => a.adAccountId === acc)?.[f] ?? [];
    patch(acc, { [f]: ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id] });
  };
  const groups = accounts.flatMap((a) => {
    const au = aud[a.adAccountId];
    const ids = a[f] ?? [];
    const accountName = accounts.length > 1 ? lk.accounts.find((x) => x.id === a.adAccountId)?.name ?? a.adAccountId : null;
    return ([false, true] as const).map((lookalike) => ({
      label: accountName ? (lookalike ? `${accountName} · Públicos Semelhantes` : accountName) : lookalike ? "Públicos Semelhantes" : "Públicos Personalizados",
      items: (Array.isArray(au) ? au : []).filter((x) => isLookalike(x) === lookalike).map((x) => ({ value: `${a.adAccountId}|${x.key}`, label: x.name, sub: x.detail, on: ids.includes(x.key), icon: lookalike ? <UsersRound className="size-3.5 shrink-0 text-blue-500" /> : <IconUsers className="size-3.5 shrink-0 text-violet-500" /> })),
    }));
  });
  const errors = [...new Set(accounts.map((a) => aud[a.adAccountId]).filter((x): x is string => typeof x === "string"))];
  const notice = accounts.some((a) => !(a.adAccountId in aud)) ? <span className="text-muted-foreground">Carregando...</span> : errors.length ? <span role="alert" className="text-destructive">{errors.join(" ")}</span> : undefined;
  return (
    <Box className={cn("space-y-2", tone)}>
      <Title icon={icon}>{title}{info && <Info help label={title} text={info} />}</Title>
      <TagList className="gap-1.5" items={tags} onRemove={toggle} />
      <div className="flex items-center gap-1">
        <Chooser keepOpen className={mini} width={360} searchPlaceholder="Buscar públicos..." groups={groups} notice={notice} emptyText="Nenhum público encontrado." disabled={noAccount} title={noAccount ? "Selecione uma conta no passo Campanha." : undefined} onOpen={() => loadAll(false)} onPick={(o) => toggle(o.value)}>
          <IconPlus />Adicionar público
        </Chooser>
        <Bubble text="Atualizar lista de públicos do Meta">
          <button type="button" aria-label="Atualizar lista de públicos do Meta" disabled={noAccount} onClick={() => loadAll(true)} className={cn(mini, "w-7 justify-center px-0 [&_svg]:size-3.5")}><IconRefresh /></button>
        </Bubble>
      </div>
    </Box>
  );
}
