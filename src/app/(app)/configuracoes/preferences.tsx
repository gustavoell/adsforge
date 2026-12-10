"use client";
import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Select } from "@/components/app/select";
import { IconCheck, IconChevronDown, IconCurrencyDollar, IconPhoto, IconSearch } from "@/components/icons/tabler";
import { IconWorld } from "@/components/icons/tabler-connections";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { popoverBox } from "../catalogo/column-filter";
import { savePreferences } from "./actions";
import { CurrencyFlag } from "./currency-flag";
import { DEFAULT_TIMEZONE, listTimezones, timezoneLabel, type TimezoneOption } from "./timezones";
import { CURRENCIES, type Currency, type Preferences as Prefs } from "./preferences-schema";
import { btn, labelClass, SettingsCard } from "./settings-card";

export type CatalogImage = { id: string; name: string; url: string | null };

// saves one field and reports via toast, as in the reference
function useSave() {
  const [busy, setBusy] = useState<string | null>(null);
  async function save(field: string, data: Prefs, ok: string): Promise<boolean> {
    setBusy(field);
    const r = await savePreferences(data).catch(() => ({ ok: false as const, error: "" }));
    setBusy(null);
    if (r.ok) toast.success(ok);
    else toast.error(r.error || "Não foi possível salvar.");
    return r.ok;
  }
  return { busy, save };
}

const CurrencyOption = ({ m }: { m: Currency }) => <span className="flex items-center gap-2"><CurrencyFlag currency={m} />{CURRENCIES.find((x) => x.id === m)?.nome}</span>;

export function PreferencesSettings({ currency: savedCurrency, timezone: savedTimezone, image: savedImage, images }: {
  currency: Currency | null; timezone: string | null; image: string | null; images: CatalogImage[];
}) {
  const { busy, save } = useSave();
  const [saved, setSaved] = useState({ currency: savedCurrency ?? "", timezone: savedTimezone ?? DEFAULT_TIMEZONE });
  const [currency, setCurrency] = useState<string>(saved.currency);
  const [timezone, setTimezone] = useState(saved.timezone);
  const [image, setImage] = useState(savedImage);

  return (
    <>
      <SettingsCard icon={IconCurrencyDollar} title="Moeda Padrão" text="Defina a moeda usada para inserir e exibir orçamentos de campanhas">
        <div className="space-y-3">
          <label htmlFor="moeda" className={labelClass}>Moeda</label>
          <Select
            id="moeda" value={currency} onChange={(e) => setCurrency(e.target.value)}
            className="h-9 w-full max-w-xs rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30"
            renderValue={(v) => (v ? <CurrencyOption m={v as Currency} /> : <span className="text-muted-foreground">{saved.currency ? "Sem moeda padrão" : "Selecione a moeda"}</span>)}
          >
            {/* "" goes back to null: budget typed in each account's currency */}
            <option value="">Sem moeda padrão</option>
            {CURRENCIES.map((m) => <option key={m.id} value={m.id} className="flex items-center gap-2"><CurrencyOption m={m.id} /></option>)}
          </Select>
          <p className="text-sm text-muted-foreground">
            {currency ? "Os orçamentos serão convertidos automaticamente para a moeda da conta de anúncio ao criar campanhas." : "Sem moeda padrão, o orçamento é digitado na moeda de cada conta."}
          </p>
        </div>
        <Button className={btn} disabled={busy !== null || currency === saved.currency}
          onClick={async () => { if (await save("moeda", { currency: (currency || null) as Currency | null }, currency ? "Moeda padrão salva." : "Moeda padrão removida.")) setSaved((s) => ({ ...s, currency })); }}>
          {busy === "moeda" ? "Salvando..." : "Salvar Moeda"}
        </Button>
      </SettingsCard>

      <SettingsCard icon={IconWorld} title="Fuso Horário" text="Defina o fuso horário usado para exibir datas e na nomenclatura de campanhas">
        <div className="space-y-3">
          <p id="fuso-rotulo" className={labelClass}>Fuso horário</p>
          <TimezonePicker value={timezone} onPick={setTimezone} />
        </div>
        <Button className={btn} disabled={busy !== null || timezone === saved.timezone}
          onClick={async () => { if (await save("fuso", { timezone }, "Fuso horário salvo.")) setSaved((s) => ({ ...s, timezone })); }}>
          {busy === "fuso" ? "Salvando..." : "Salvar Fuso Horário"}
        </Button>
      </SettingsCard>

      <SettingsCard icon={IconPhoto} title="Imagem Padrão do Catálogo" text="Imagem que será usada por padrão em campanhas de catálogo">
        <div className="grid grid-cols-4 gap-2 rounded-lg border p-2 sm:grid-cols-6 md:grid-cols-8">
          {images.length === 0 && (
            <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
              Nenhuma imagem na Biblioteca de Mídia. <Link href="/midia" className="text-primary hover:underline">Enviar imagens</Link>
            </p>
          )}
          {images.map((m) => {
            const sel = m.id === image;
            return (
              <button key={m.id} type="button" aria-pressed={sel} title={m.name} onClick={() => setImage(sel ? null : m.id)}
                className={cn("relative aspect-square cursor-pointer overflow-hidden rounded-lg border-2 transition-all", sel ? "border-primary ring-2 ring-primary/20" : "border-transparent hover:border-muted-foreground/30")}>
                {m.url ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.url} alt={m.name} loading="lazy" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center bg-muted"><IconPhoto className="size-5 text-muted-foreground" /></span>}
                {sel && <span className="absolute inset-0 flex items-center justify-center bg-primary/20"><IconCheck className="size-6 text-primary" /></span>}
              </button>
            );
          })}
        </div>
        {/* as in the reference, it stays enabled even without changes */}
        <Button className={btn} disabled={busy !== null} onClick={() => void save("imagem", { catalogImageId: image }, "Imagem padrão salva.")}>
          {busy === "imagem" ? "Salvando..." : "Salvar Imagem"}
        </Button>
      </SettingsCard>
    </>
  );
}

// the reference's search popover (cmdk): Populares and Todos os fusos groups, ✓ on the chosen one, ↑/↓/Enter
function TimezonePicker({ value, onPick }: { value: string; onPick: (tz: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const timezones = useMemo(() => listTimezones(), []);
  const t = q.trim().toLowerCase();
  const filterList = (l: TimezoneOption[]) => l.filter((f) => !t || f.label.toLowerCase().includes(t));
  const groups = [["Populares", filterList(timezones.popular)], ["Todos os fusos", filterList(timezones.all)]] as const;
  const flat = groups.flatMap(([, l]) => l);
  const pick = (tz: string) => { setOpen(false); setQ(""); onPick(tz); };
  const moveTo = (i: number) => { setHighlighted(i); listRef.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" }); };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setHighlighted(0); if (!o) setQ(""); }}>
      <Popover.Trigger role="combobox" aria-labelledby="fuso-rotulo"
        className="inline-flex h-9 w-full max-w-md cursor-pointer items-center justify-between rounded-md border bg-background px-4 py-2 text-sm font-normal shadow-xs outline-none transition-[color,box-shadow] hover:bg-muted focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border-input dark:bg-input/30 dark:hover:bg-input/50">
        <span className="text-left break-words whitespace-normal">{timezoneLabel(value)}</span>
        <IconChevronDown className="ml-2 size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={inputRef} className={cn(popoverBox, "w-[var(--anchor-width)] rounded-md p-0")}>
            <div className="flex h-9 items-center gap-2 border-b px-3">
              <IconSearch className="size-4 shrink-0 opacity-50" />
              <input
                ref={inputRef} value={q} placeholder="Buscar fuso horário..." aria-label="Buscar fuso horário"
                onChange={(e) => { setQ(e.target.value); setHighlighted(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (flat.length) moveTo(Math.min(Math.max(highlighted + (e.key === "ArrowDown" ? 1 : -1), 0), flat.length - 1)); }
                  else if (e.key === "Enter" && flat[highlighted]) { e.preventDefault(); pick(flat[highlighted].tz); }
                }}
                className="h-10 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div ref={listRef} role="listbox" className="max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto">
              {!flat.length ? <p className="py-6 text-center text-sm">Nenhum fuso horário encontrado</p> : groups.map(([groupName, l], g) => l.length > 0 && (
                <div key={groupName} role="group" aria-label={groupName} className="p-1">
                  <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{groupName}</p>
                  {l.map((f, j) => {
                    const n = (g ? groups[0][1].length : 0) + j;
                    return (
                      <button key={f.tz} type="button" role="option" data-i={n} aria-selected={n === highlighted} onMouseEnter={() => setHighlighted(n)} onClick={() => pick(f.tz)}
                        className={cn("relative flex w-full cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none", n === highlighted && "bg-accent text-accent-foreground")}>
                        <IconCheck className={cn("mr-2 size-4", f.tz === value ? "opacity-100" : "opacity-0")} />{f.label}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
