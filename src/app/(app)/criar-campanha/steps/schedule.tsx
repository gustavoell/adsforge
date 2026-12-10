"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { ArrowRight, Globe } from "lucide-react";
import { IconAlertTriangle, IconBolt, IconCalendarClock, IconCalendarDue, IconCircleCheck, IconClock, IconCurrencyDollar, IconHourglass, IconInfoCircle } from "@/components/icons/tabler";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { nowIn, MIN_DURATION, minutesBetween } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import type { Draft, StepProps } from "../types";
import { DateButton, isoDay } from "./calendar";
import { field, InfoTip, Section, Switch } from "./ui";
import { Select } from "@/components/app/select";

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const ALL_CELLS = Array.from({ length: 168 }, (_, c) => c);
const HOUR_LABEL: Record<number, string> = { 0: "12am", 6: "6am", 12: "12pm", 18: "6pm" };
type Sch = NonNullable<Draft["schedule"]>;
type Hours = NonNullable<Sch["hours"]>;
// like the reference: the grid starts empty, in the viewer's timezone
const DEFAULT_HOURS: Hours = { tz: "USER", blocks: [] };
// ISO (old draft) -> wall-clock time "YYYY-MM-DDTHH:mm" in the browser's time
const toLocal = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : undefined);
// no tz = old draft with ISO: converts once to wall-clock time before editing
const normalize = (sch: Sch = {}): Sch => {
  const s: Sch = sch.tz ? sch : { ...sch, start: toLocal(sch.start), end: toLocal(sch.end), tz: "account" };
  // old hours were a single block ({days,startHour,endHour}, in the account's timezone): they become the block list
  return s.hours && !s.hours.blocks ? { ...s, hours: { tz: "ADVERTISER", blocks: [s.hours as unknown as Hours["blocks"][number]] } } : s;
};
// the reference's default end when switched on: today + 7 days at 23:59
const defaultEnd = () => { const d = new Date(); d.setDate(d.getDate() + 7); return `${isoDay(d)}T23:59`; };
export const withEnd = (sch?: Sch): Sch => { const c = normalize(sch); return c.end ? c : { ...c, end: defaultEnd() }; };
// "2026-12-04T23:59" -> "04/12/26 23:59"
const formatLine = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(2, 4)} ${v.slice(11, 16)}`;
// "Agora" line with seconds, like the reference
const seconds = (ms: number) => new Intl.DateTimeFormat("pt-BR", { second: "2-digit" }).format(ms).padStart(2, "0");
// "0h02" / "23h58"
const hm = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`;
// adds minutes to a wall-clock time
const addMinutes = (v: string, min: number) => new Date(Date.parse(`${v}:00Z`) + min * 60000).toISOString().slice(0, 16);
const duration = (min: number) => {
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60);
  const dd = d ? `${d} ${d === 1 ? "dia" : "dias"}` : "", hh = h ? `${h}h` : "";
  return dd && hh ? `${dd} e ${hh}` : dd || hh || `${Math.max(1, Math.round(min))} min`;
};
// 7×24 grid: each cell is day*24 + hour (0 = Sun 0h)
const cellsOf = (h: Hours) => new Set(h.blocks.flatMap((b) => b.days.flatMap((d) => HOURS.slice(b.startHour, b.endHour).map((x) => d * 24 + x))));
// cells -> blocks: consecutive hours of each day become a range and equal ranges merge the days (the adset_schedule the reference sends)
const blocksOf = (on: Set<number>) => {
  const m = new Map<string, Hours["blocks"][number]>();
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) {
    if (!on.has(d * 24 + h) || (h > 0 && on.has(d * 24 + h - 1))) continue;
    let end = h + 1;
    while (end < 24 && on.has(d * 24 + end)) end++;
    const b = m.get(`${h}-${end}`);
    if (b) b.days.push(d); else m.set(`${h}-${end}`, { days: [d], startHour: h, endHour: end });
  }
  return [...m.values()];
};

// the reference's 16px radio: field border and background always; the chosen one only gets the 8px blue dot; with the radio (`group`) keyboard-focused, border and ring on it
export const RadioDot = ({ on }: { on: boolean }) => <span aria-hidden className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30 shadow-xs group-focus-visible:border-ring group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50">{on && <span className="size-2 rounded-full bg-primary" />}</span>;

const TimeInput = ({ value, onChange, disabled, label }: { value?: string; onChange: (v: string) => void; disabled?: boolean; label: string }) => (
  <input type="time" aria-label={label} disabled={disabled} value={value ?? ""} onChange={(e) => e.target.value && onChange(e.target.value)} className={cn(field, "w-[75px] cursor-text sm:w-[85px] [&::-webkit-calendar-picker-indicator]:hidden")} />
);

// the reference's hours grid: clicking toggles the cell, dragging paints, the day toggles the row and "Todos os dias" toggles everything
function HoursGrid({ value, onChange }: { value: Hours; onChange: (h: Hours) => void }) {
  const on = cellsOf(value);
  // painting: applied value and accumulated cells (consecutive events don't wait for the next render)
  const drag = useRef<{ v: boolean; s: Set<number> } | null>(null);
  const commit = (s: Set<number>) => onChange({ ...value, blocks: blocksOf(s) });
  // turns everything on if any cell is missing; with all on, turns off
  const toggle = (cs: number[]) => { const v = cs.some((c) => !on.has(c)), s = new Set(on); for (const c of cs) if (v) s.add(c); else s.delete(c); commit(s); };
  const paint = (c: number) => { const a = drag.current; if (!a || a.s.has(c) === a.v) return; if (a.v) a.s.add(c); else a.s.delete(c); commit(a.s); };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => toggle(ALL_CELLS)} className="cursor-pointer rounded-md border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">Todos os dias</button>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <div className="min-w-[760px] select-none p-2">
          <div className="flex">
            <div aria-hidden className="w-12 shrink-0" />
            <div className="flex flex-1">{HOURS.map((x) => <div key={x} className="flex-1 text-center text-[10px] font-medium text-muted-foreground">{HOUR_LABEL[x] ?? ""}</div>)}</div>
          </div>
          {DAYS.map((d, i) => (
            <div key={d} className="flex items-center">
              <button type="button" title={`Ligar/desligar ${d} inteiro`} onClick={() => toggle(HOURS.map((x) => i * 24 + x))} className="w-12 shrink-0 cursor-pointer py-1 pr-2 text-right text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">{d}</button>
              <div className="flex flex-1">
                {HOURS.map((x) => {
                  const c = i * 24 + x, isOn = on.has(c);
                  return (
                    <button
                      key={x} type="button" aria-pressed={isOn} aria-label={`${d} ${x}h`} title={`${d} ${String(x).padStart(2, "0")}:00`}
                      // releasing the button anywhere ends the drag: a drag that starts outside the cells doesn't reuse the old Set
                      onMouseDown={(e) => { if (e.button) return; drag.current = { v: !isOn, s: new Set(on) }; window.addEventListener("mouseup", () => { drag.current = null; }, { once: true }); paint(c); }}
                      // button released outside the grid: stops painting
                      onMouseEnter={(e) => { if (e.buttons & 1) paint(c); else drag.current = null; }}
                      // keyboard (Enter/Space) arrives as a click without detail; the mouse already toggled on mousedown
                      onClick={(e) => { if (!e.detail) toggle([c]); }}
                      className={cn("h-6 flex-1 cursor-pointer border-r border-b border-border/40 transition-colors", x % 6 === 0 && "border-l border-l-border", isOn ? "bg-primary hover:bg-primary/90" : "bg-muted/30 hover:bg-primary/20")}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      {!on.size && <div className="flex items-center gap-2 px-1 text-xs text-warning"><IconInfoCircle className="size-3.5 shrink-0" /><span>Selecione ao menos um horário.</span></div>}
    </>
  );
}

// memberTimezone: the "Fuso do AdsForge" is the one from the member's Settings (default São Paulo)
export function Schedule({ cfg, set, accountTz, memberTimezone }: Pick<StepProps, "cfg" | "set"> & { accountTz?: string | null; memberTimezone: string }) {
  const ex = cfg.existingCampaign;
  const lifetime = cfg.budget?.type === "lifetime" || !!ex?.lifetime;
  const [now, setNow] = useState<number | null>(null); // client only, avoids a hydration mismatch
  const [dlg, setDlg] = useState(false);
  useEffect(() => { const t = () => setNow(Date.now()); const i = setInterval(t, 1000); const o = setTimeout(t, 0); return () => { clearInterval(i); clearTimeout(o); }; }, []);
  const cur = normalize(cfg.schedule);
  const upd = (p: Partial<Sch>) => set({ schedule: { ...cur, ...p } });
  const endShown = lifetime || !!cur.end;
  const missing = [!lifetime && "Orçamento vitalício", !cur.end && "Data de término"].filter((x): x is string => !!x);
  const canUseHours = !ex || !!ex.lifetime; // an existing campaign with a daily budget doesn't become lifetime from here
  const h = cur.hours;
  // like the reference: Daily or end switched off remove the hours, but "Ativar e continuar" comes back with the last grid; only the switch resets it
  // shortcut: the stored grid is lost when leaving the step; store it in the draft if it needs to survive a step change
  const lastGrid = useRef<Hours | undefined>(undefined);
  useEffect(() => { if (h) lastGrid.current = h; }, [h]);
  const today = now ? nowIn(now).slice(0, 10) : undefined;
  const accountNow = now ? nowIn(now, cur.tz === "single" ? memberTimezone : accountTz) : undefined;
  const start = cur.start ?? accountNow;
  const dur = cur.end && start ? minutesBetween(start, cur.end) : 0;
  const tooShort = !!cur.end && !!start && dur < MIN_DURATION; // the reference requires 24 h between start and end
  const pastStart = !!cur.start && !!accountNow && cur.start < accountNow;
  const suggestion = start ? addMinutes(start, MIN_DURATION + 5) : undefined;
  const tomorrow = today ? addMinutes(`${today}T00:00`, 1440).slice(0, 10) : undefined;
  // "Ativar e continuar": sets Lifetime, turns on the end date and turns on the hours
  const activate = () => { set({ budget: { ...(cfg.budget ?? { mode: "CBO" as const, amount: 0 }), type: "lifetime" }, schedule: { ...cur, end: cur.end ?? defaultEnd(), hours: h ?? lastGrid.current ?? DEFAULT_HOURS } }); setDlg(false); };
  const setDayTime = (v: string | undefined, which: "start" | "end", t: string) => { const d = v?.slice(0, 10) ?? today; if (d) upd(which === "start" ? { start: `${d}T${t}` } : { end: `${d}T${t}` }); };

  return (
    <Section title="Agendamento" icon={IconCalendarClock} iconClassName="size-4 text-foreground">
      {/* the reference separates the schedule blocks by 16px (Section uses 12) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm font-medium"><IconClock className="size-4 text-primary" />Programação</span>
          {/* loose label like the reference: only the switch toggles */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Data de término</span>
            <span className="inline-flex scale-90"><Switch on={endShown} disabled={lifetime} label="Data de término" onChange={(v) => upd(v ? { end: cur.end ?? defaultEnd() } : { end: undefined, hours: undefined })} /></span>
          </div>
        </div>
        {lifetime && <p className="text-[11px] leading-snug text-muted-foreground">Com orçamento vitalício a data de término é obrigatória (o Facebook recusa conjuntos sem ela).</p>}

        <div className="space-y-2">
          <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">Modo de fuso horário<InfoTip text="Cada conta usa o fuso configurado no Facebook dela, o que preserva contas em fusos diferentes. O fuso do AdsForge sobrescreve isso e força o fuso das suas Configurações (padrão São Paulo) em todas as contas selecionadas." label="Modo de fuso horário" /></span>
          <div role="radiogroup" aria-label="Modo de fuso horário" className="grid gap-2 sm:grid-cols-2">
            {([["account", "Fuso de cada conta de anúncio"], ["single", "Fuso do AdsForge"]] as const).map(([v, t]) => (
              // like the reference's RadioGroup: one Tab stop (the checked option) and the arrows check and focus the other one
              <button key={v} type="button" role="radio" aria-checked={cur.tz === v} tabIndex={cur.tz === v ? 0 : -1} onClick={() => upd({ tz: v })}
                onKeyDown={(e) => { if (!e.key.startsWith("Arrow")) return; e.preventDefault(); upd({ tz: v === "account" ? "single" : "account" }); ((e.currentTarget.nextElementSibling ?? e.currentTarget.previousElementSibling) as HTMLElement | null)?.focus(); }}
                className={cn("group flex cursor-pointer items-start gap-2 rounded-[10px] border p-3 text-left outline-none transition-colors", cur.tz === v ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
                <RadioDot on={cur.tz === v} /><span className="text-sm font-medium">{t}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <div className="space-y-2 rounded-[10px] bg-accent/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">Início<InfoTip text={"Com \"Agora\", a campanha entra em veiculação assim que o Facebook aprovar. Sem ele, escolha data e horário de início."} label="Início" /></span>
              <button type="button" aria-pressed={!cur.start} onClick={() => upd({ start: cur.start || !tomorrow ? undefined : `${tomorrow}T00:01` })} className={cn("inline-flex h-7 cursor-pointer items-center gap-1 rounded-[8px] px-2.5 text-xs font-medium outline-none transition-[color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50", cur.start ? "border border-input bg-input/30 shadow-xs hover:bg-input/50" : "bg-primary text-primary-foreground hover:bg-primary/90")}><IconBolt className="size-3.5" />Agora</button>
            </div>
            <div className="flex gap-2">
              <DateButton label="Início" value={cur.start?.slice(0, 10)} emptyText="Agora" min={today} today={today} onChange={(d) => upd({ start: `${d}T${cur.start?.slice(11, 16) || "00:01"}` })} />
              <TimeInput label="Horário de início" value={cur.start?.slice(11, 16)} onChange={(t) => setDayTime(cur.start, "start", t)} />
            </div>
          </div>
          <div className={cn("space-y-2 rounded-[10px] p-3 transition-all", endShown ? "bg-accent/30" : "bg-muted/30 opacity-50")}>
            <span className="block text-xs font-medium text-muted-foreground">Término</span>
            {/* like the reference: the 1st allowed day is the start's, or the next day in the account's timezone with "Agora" (24 h minimum) */}
            <div className="flex gap-2">
              <DateButton label="Data de término" disabled={!endShown} value={cur.end?.slice(0, 10)} emptyText={endShown ? "Selecione" : "Sem limite"} min={cur.start?.slice(0, 10) ?? (accountNow && addMinutes(accountNow, 1440).slice(0, 10))} today={today} onChange={(d) => upd({ end: `${d}T${cur.end?.slice(11, 16) || "23:59"}` })} />
              <TimeInput label="Hora de término" disabled={!endShown} value={cur.end?.slice(11, 16)} onChange={(t) => setDayTime(cur.end, "end", t)} />
            </div>
          </div>
        </div>

        {dur > 0 && !tooShort && (
          <div className="flex items-center gap-2 rounded-[10px] border border-primary/20 bg-primary/5 px-3 py-2">
            <IconHourglass className="size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-primary">Duração: {duration(dur)}</p>
              {pastStart && <p className="text-[10px] text-muted-foreground">* O início já passou, e a campanha começará imediatamente.</p>}
            </div>
          </div>
        )}
        {tooShort && (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-warning">
            <div className="flex items-start gap-2">
              <IconAlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="text-sm font-medium">Duração mínima de 24 horas</p>
                <p className="text-xs">{dur <= 0 ? "O término está antes do início. Ajuste a data ou o horário de término." : `A janela configurada mede ${hm(dur)}; faltam ${hm(MIN_DURATION - dur)} para o mínimo.`}</p>
              </div>
            </div>
            {suggestion && (
              <div className="flex items-center justify-between gap-2 border-t border-warning/20 pt-2 text-xs">
                <span><strong>Sugestão:</strong> {formatLine(suggestion).replace(" ", " às ")}</span>
                <Button type="button" variant="outline" size="sm" className="h-7 border-warning/40 bg-transparent text-xs font-medium text-warning hover:bg-warning/10 hover:text-warning" onClick={() => upd({ end: suggestion })}>Aplicar</Button>
              </div>
            )}
          </div>
        )}
        {pastStart && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-destructive">
            <IconAlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="text-sm font-medium">Esse horário já passou</p>
              <p className="text-xs opacity-80">O horário de início já passou em todas as contas selecionadas. Escolha um horário futuro ou a data de amanhã.</p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
          <IconInfoCircle className="size-3.5 shrink-0" />
          <span>
            {cur.start ? formatLine(cur.start) : <><span className="font-medium text-foreground">Agora</span> {now ? `${formatLine(nowIn(now))}:${seconds(now)}` : "…"}</>}
            {cur.end ? <><ArrowRight className="mx-1.5 inline size-3 text-primary" />{formatLine(cur.end)}</> : <span className="ml-1 text-warning">(contínuo)</span>}
          </span>
        </div>
        {cur.tz === "single" && <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground/70"><Globe className="size-3 shrink-0" />Fuso horário: {memberTimezone}</p>}

        <div className="space-y-4 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-medium"><IconClock className="size-4 text-primary" />Horários de veiculação</span>
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">Veicular só em horários específicos
              <span className="inline-flex scale-90"><Switch on={!!h} disabled={!canUseHours && !h} label="Veicular só em horários específicos" onChange={(v) => { lastGrid.current = undefined; if (!v) upd({ hours: undefined }); else if (missing.length) setDlg(true); else upd({ hours: DEFAULT_HOURS }); }} /></span>
            </label>
          </div>
          {!!missing.length && (
            <button type="button" disabled={!canUseHours} onClick={() => setDlg(true)} className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-[8px] border border-warning/30 bg-warning/10 px-2 py-1 text-left text-warning transition-colors hover:bg-warning/20 disabled:cursor-not-allowed">
              <IconAlertTriangle className="size-3.5 shrink-0" /><span className="min-w-0 text-[11px] leading-snug">Requer {missing.join(" e ")}</span>
            </button>
          )}
          {h && !missing.length && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-muted-foreground">Fuso horário dos horários</span>
                <div className="relative w-full sm:w-[280px]">
                  <Globe className="pointer-events-none absolute left-[13px] top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Select aria-label="Fuso horário dos horários" value={h.tz} onChange={(e) => upd({ hours: { ...h, tz: e.target.value as Hours["tz"] } })} className={cn(field, "w-full pl-9")}>
                    <option value="USER">Fuso do espectador</option>
                    <option value="ADVERTISER">Fuso da conta de anúncio</option>
                  </Select>
                </div>
              </div>
              <HoursGrid value={h} onChange={(hours) => upd({ hours })} />
            </div>
          )}
        </div>
      </div>

      <AlertDialog.Root open={dlg} onOpenChange={setDlg}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex flex-col gap-2">
              <AlertDialog.Title className="text-lg font-semibold leading-none">Ativar agendamento por horários</AlertDialog.Title>
              {/* like the reference, the list of what's missing goes inside the description */}
              <AlertDialog.Description render={<div />} className="space-y-3 text-sm text-muted-foreground">
                <span className="block">Veicular só em horários específicos exige que a campanha tenha estas configurações. Deseja ativá-las agora?</span>
                <ul className="space-y-1.5">
                  {missing.map((f) => <li key={f} className="flex items-center gap-2 text-sm text-foreground">{f === "Data de término" ? <IconCalendarDue className="size-4 shrink-0 text-primary" /> : <IconCurrencyDollar className="size-4 shrink-0 text-primary" />}{f}</li>)}
                </ul>
              </AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close render={<Button variant="outline" className="px-4" />}>Cancelar</AlertDialog.Close>
              <Button onClick={activate}><IconCircleCheck className="mr-1.5" />Ativar e continuar</Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </Section>
  );
}
