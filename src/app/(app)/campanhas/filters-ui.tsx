"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Tip } from "@/components/tip";
import { IconCalendar, IconChevronDown, IconChevronLeft, IconChevronRight, IconCopy, IconFilter, IconRefresh, IconX } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { BUCKETS, CAMPAIGN_PERIODS, statusLabel, type Bucket, type CampaignPeriod } from "@/lib/campaigns";
import { cn } from "@/lib/utils";
import { popupBox, CheckBox } from "../criar-campanha/steps/account-picker";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const SHORT_MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const parts = (s: string) => { const [, m, d] = s.split("-"); return { m: Number(m) - 1, d }; };
// custom trigger from the reference: "dd MMM - dd MMM" (pt-BR)
const short = (s: string) => { const p = parts(s); return `${p.d} ${SHORT_MONTHS[p.m]}`; };

function Calendar({ start, end, onPick }: { start: string | null; end: string | null; onPick: (start: string | null, end: string | null) => void }) {
  const today = new Date();
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const blanks = month.getDay();
  const limit = iso(today);
  // whole weeks with the neighboring months' days dimmed (the reference's showOutsideDays)
  const cells = Math.ceil((blanks + days) / 7) * 7;
  const pick = (d: string) => {
    if (!start || end) return onPick(d, null);
    const [a, b] = d < start ? [d, start] : [start, d];
    onPick(a, b);
  };
  const nav = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div className="rounded-md border border-border p-3">
      <div className="mb-2 flex items-center justify-between text-sm">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Mês anterior" onClick={() => nav(-1)}><IconChevronLeft /></Button>
        <span className="font-medium">{`${LONG_MONTHS[month.getMonth()]} ${month.getFullYear()}`}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Próximo mês" onClick={() => nav(1)}><IconChevronRight /></Button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
        {["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => <span key={d} className="text-muted-foreground">{d}</span>)}
        {Array.from({ length: cells }, (_, i) => {
          const day = new Date(month.getFullYear(), month.getMonth(), i - blanks + 1);
          const d = iso(day);
          const outside = day.getMonth() !== month.getMonth();
          const fut = d > limit;
          const sel = d === start || d === end;
          const inside = start && end && d > start && d < end;
          return (
            <button key={d} type="button" disabled={fut} onClick={() => pick(d)}
              className={cn("size-8 text-sm", sel ? "rounded-md bg-primary text-primary-foreground" : inside ? "bg-accent" : d === limit ? "rounded-md bg-accent text-accent-foreground" : "rounded-md hover:bg-accent",
                !sel && outside && "text-muted-foreground", fut && "text-muted-foreground/40 hover:bg-transparent")}>{day.getDate()}</button>
          );
        })}
      </div>
    </div>
  );
}

export function PeriodPicker({ period, range, onPreset, onRange }: {
  period: CampaignPeriod; range: { since: string; until: string } | null; onPreset: (p: CampaignPeriod) => void; onRange: (from: string, to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(range?.since ?? null);
  const [end, setEnd] = useState<string | null>(range?.until ?? null);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<Button variant="outline" className="h-9 w-full justify-start gap-2 text-sm font-normal sm:w-auto sm:min-w-[160px]" />}>
        <IconCalendar className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{range ? `${short(range.since)} - ${short(range.until)}` : CAMPAIGN_PERIODS[period].triggerLabel}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup className={cn(popupBox, "flex w-auto flex-col")}>
            <div className="space-y-2 border-b border-border p-3">
              <p className="text-sm font-medium">Período rápido</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(CAMPAIGN_PERIODS) as CampaignPeriod[]).map((p) => (
                  <Button key={p} type="button" size="sm" variant={!range && p === period ? "default" : "outline"} className="h-8 text-xs" onClick={() => { onPreset(p); setOpen(false); }}>{CAMPAIGN_PERIODS[p].quickLabel}</Button>
                ))}
              </div>
            </div>
            <div className="p-3">
              <p className="mb-2 text-sm font-medium">Personalizado</p>
              <Calendar start={start} end={end} onPick={(a, b) => { setStart(a); setEnd(b); }} />
              {/* like the reference: only applies on the button, after picking start and end */}
              {start && end && (
                <div className="mt-3 space-y-2">
                  <p className="text-center text-xs text-muted-foreground">{`${EN_MONTHS[parts(start).m]} ${parts(start).d} - ${parts(end).d} de ${LONG_MONTHS[parts(end).m]}`}</p>
                  <Button type="button" size="sm" className="h-8 w-full text-xs" onClick={() => { onRange(start, end); setOpen(false); }}>Aplicar período</Button>
                </div>
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// dot + label of the delivery status (tip with the explanation, 300 ms like the reference)
export function DeliveryStatus({ b, tip = true }: { b: Bucket; tip?: boolean }) {
  const x = BUCKETS.find((y) => y.id === b)!;
  const badge = (
    <span className={cn("inline-flex items-center gap-2", tip && "cursor-help")}>
      <span className={cn("inline-block size-2.5 rounded-full border-2", x.dotClass)} />
      <span className="text-sm font-medium">{x.label}</span>
    </span>
  );
  return tip ? <Tip delay={300} text={x.tip} className="max-w-[260px] text-center">{badge}</Tip> : badge;
}

export function StatusFilter({ value, onChange }: { value: Bucket[]; onChange: (v: Bucket[]) => void }) {
  const anchor = useRef<number | null>(null); // Shift+click base
  const all = value.length === BUCKETS.length;
  const none = !value.length;
  const toggle = (b: Bucket, i: number, shift: boolean) => {
    const turnOn = !value.includes(b);
    if (shift && anchor.current != null && anchor.current !== i) {
      const [a, z] = anchor.current < i ? [anchor.current, i] : [i, anchor.current];
      const s = new Set(value);
      for (const x of BUCKETS.slice(a, z + 1)) if (turnOn) s.add(x.id); else s.delete(x.id);
      onChange(BUCKETS.filter((x) => s.has(x.id)).map((x) => x.id));
    } else onChange(turnOn ? BUCKETS.filter((x) => x.id === b || value.includes(x.id)).map((x) => x.id) : value.filter((x) => x !== b));
    anchor.current = i;
  };
  const link = "cursor-pointer text-[11px] text-primary hover:underline disabled:cursor-default disabled:no-underline disabled:opacity-50";
  return (
    <Popover.Root>
      <Popover.Trigger render={<Button variant="outline" className="h-9 w-full justify-between px-3 text-sm font-normal sm:w-[200px]" />}>
        <span className="flex min-w-0 items-center gap-2"><IconFilter className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{statusLabel(value)}</span></span>
        <IconChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup className={cn(popupBox, "w-64")}>
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <p className="text-xs font-medium text-muted-foreground">Filtrar por status</p>
              <div className="flex items-center gap-2">
                <button type="button" className={link} disabled={all} onClick={() => onChange(BUCKETS.map((b) => b.id))}>Selecionar todos</button>
                <span className="text-muted-foreground/40">·</span>
                <button type="button" className={link} disabled={none} onClick={() => onChange([])}>Limpar</button>
              </div>
            </div>
            <div className="max-h-72 select-none overflow-y-auto py-1">
              {BUCKETS.map((b, i) => (
                <button key={b.id} type="button" role="checkbox" aria-checked={value.includes(b.id)} onClick={(e) => toggle(b.id, i, e.shiftKey)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-accent/50">
                  <CheckBox soft on={value.includes(b.id)} />
                  <DeliveryStatus b={b.id} tip={false} />
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// icon that spins while the server refetches from Meta
export function useRefresh() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return { pending, refresh: () => start(() => router.refresh()) };
}

export function RefreshButton({ pending, refresh }: ReturnType<typeof useRefresh>) {
  return (
    <Tip text="Atualizar (busca dados frescos)">
      <Button type="button" variant="ghost" size="icon" className="size-9" aria-label="Atualizar" disabled={pending} onClick={refresh}><IconRefresh className={cn("size-4", pending && "animate-spin")} /></Button>
    </Tip>
  );
}

export type Duplication = { id: string; actor: string; target: string; account: string; ok: boolean; error: string; when: string };

// each record is the synchronous copy of 1 campaign: a 1-item job, already finished (100%)
function DuplicationItem({ d }: { d: Duplication }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border border-border p-3 text-sm">
      <button type="button" className="flex w-full cursor-pointer items-center justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <span className="flex items-center gap-1.5 font-medium"><IconChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />Campanhas</span>
        <span className="text-xs text-muted-foreground">{d.ok ? "Concluído" : "Falhou"}</span>
      </button>
      <div className="mt-2 flex items-center gap-2">
        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-primary/20"><div className="h-full w-full bg-primary" /></div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">1/1 cópias</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {new Date(d.when).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
          {!d.ok && <span className="ml-2 text-destructive">1 com erro</span>}
        </span>
      </div>
      {open && (
        <div className="mt-3 space-y-1.5 border-t border-border pt-3">
          <div className="rounded bg-muted/40 px-2 py-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium">{d.target}<span className="ml-1 text-muted-foreground">#1</span></span>
              <span className={cn("shrink-0", d.ok ? "text-muted-foreground" : "text-destructive")}>{d.ok ? "Criado" : "Falhou"}</span>
            </div>
            <div className="mt-0.5 space-y-0.5 text-muted-foreground">
              <div className="truncate">Origem: <span className="font-mono">{d.target}</span></div>
              {(d.account || d.actor) && <div className="truncate">{[d.account, d.actor].filter(Boolean).join(" · ")}</div>}
              {d.error && <div className="text-destructive">{d.error}</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function DuplicationsButton({ items }: { items: Duplication[] }) {
  const { pending, refresh } = useRefresh();
  return (
    <Dialog.Root>
      <Dialog.Trigger render={<Button variant="outline" size="sm" className="h-7 text-xs" />}><IconCopy className="mr-1 size-3" />Duplicações</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-300 ease-in-out data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col gap-4 overflow-x-hidden border-l border-border bg-background shadow-lg outline-none transition-transform duration-300 ease-in-out data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full sm:max-w-md">
          <div className="flex flex-col gap-1.5 p-4">
            <div className="flex items-center justify-between gap-2 pr-8">
              <div className="space-y-1">
                <Dialog.Title className="text-lg font-semibold leading-none text-foreground">Duplicações</Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">Acompanhe as duplicações em andamento e recentes.</Dialog.Description>
              </div>
              <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Sincronizar" disabled={pending} onClick={refresh}><IconRefresh className={cn("size-4", pending && "animate-spin")} /></Button>
            </div>
          </div>
          <div className="mt-4 space-y-2 overflow-y-auto px-4 pb-4">
            {items.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma duplicação ainda.</p>}
            {items.map((d) => <DuplicationItem key={d.id} d={d} />)}
          </div>
          <Dialog.Close className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"><IconX className="size-4" /><span className="sr-only">Fechar</span></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
