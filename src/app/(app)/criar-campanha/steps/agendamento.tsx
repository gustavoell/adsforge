"use client";
import { CalendarClock, Clock, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { StepProps } from "../types";
import { field, InfoTip, Section, Switch } from "./ui";
import { Box, Pick as Opcao, Selo } from "./c3";
import { Select } from "@/components/app/select";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const HORAS = Array.from({ length: 25 }, (_, h) => h);
// ISO (rascunho antigo) -> valor de <input type="datetime-local"> na hora do navegador
const toLocal = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : undefined);

export function Agendamento({ cfg, set }: Pick<StepProps, "cfg" | "set">) {
  const sch = cfg.schedule ?? {};
  const lifetime = cfg.budget?.type === "lifetime" || !!cfg.existingCampaign?.lifetime;
  const [endOn, setEndOn] = useState(!!sch.end);
  const [startDate, setStartDate] = useState(!!sch.start);
  const [agora, setAgora] = useState<string | null>(null); // só no cliente, evita diferença na hidratação
  useEffect(() => { const t = () => setAgora(new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).replace(",", "")); const i = setInterval(t, 1000); const o = setTimeout(t, 0); return () => { clearInterval(i); clearTimeout(o); }; }, []);
  // sem tz = rascunho antigo com ISO: converte uma vez para hora de parede antes de editar
  const cur = sch.tz ? sch : { ...sch, start: toLocal(sch.start), end: toLocal(sch.end), tz: "account" as const };
  const upd = (p: Partial<typeof sch>) => set({ schedule: { ...cur, ...p } });
  const endShown = endOn || lifetime || !!sch.end;
  const hoursOk = lifetime && !!sch.end;
  const h = sch.hours;

  return (
    <Section title="Agendamento" icon={CalendarClock}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold"><Clock className="size-3.5 text-primary" />Programação{lifetime && <span className="ml-2 text-[11px] font-normal text-muted-foreground">término obrigatório com orçamento total</span>}</span>
        <label className="flex items-center gap-2 text-[13px]">Data de término
          <Switch on={endShown} disabled={lifetime} label="Data de término" onChange={(v) => { setEndOn(v); if (!v) upd({ end: undefined, hours: undefined }); }} />
        </label>
      </div>

      <div className="space-y-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium">Modo de fuso horário<InfoTip text="Fuso de cada conta: a mesma hora de parede vale no fuso de cada conta. Fuso único: horário de Brasília (America/Sao_Paulo) em todas as contas." /></span>
        <div role="radiogroup" aria-label="Modo de fuso horário" className="grid gap-2 sm:grid-cols-2">
          <Opcao on={cur.tz === "account"} onClick={() => upd({ tz: "account" })} title="Fuso de cada conta de anúncio" />
          <Opcao on={cur.tz === "single"} onClick={() => upd({ tz: "single" })} title="Fuso único (Brasília)" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Box className="min-h-24 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium">Início<InfoTip text="Agora: a campanha começa assim que for publicada." /></span>
            <button type="button" onClick={() => { setStartDate(false); upd({ start: undefined }); }} className="inline-flex h-7 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/85"><Zap className="size-3" />Agora</button>
          </div>
          <Select aria-label="Início" className={`${field} w-full`} value={startDate ? "date" : "now"} onChange={(e) => { const d = e.target.value === "date"; setStartDate(d); if (!d) upd({ start: undefined }); }}>
            <option value="now">Agora</option><option value="date">Data e hora</option>
          </Select>
          {startDate
            ? <input type="datetime-local" aria-label="Data e hora de início" className={`${field} w-full`} value={cur.start ?? ""} onChange={(e) => upd({ start: e.target.value || undefined })} />
            : <p className="flex items-center gap-1 text-[11px] text-muted-foreground" suppressHydrationWarning><Clock className="size-3" /><b className="font-semibold text-foreground">Agora</b> {agora ?? "…"}{!endShown && <span className="text-amber-400">(contínuo)</span>}</p>}
        </Box>
        <Box className={cn("min-h-24 space-y-1.5", !endShown && "opacity-60")}>
          <span className="block text-xs font-medium">Término</span>
          {endShown
            ? <input type="datetime-local" aria-label="Término" className={`${field} w-full`} value={cur.end ?? ""} onChange={(e) => upd({ end: e.target.value || undefined })} />
            : <input disabled aria-label="Término" value="Sem limite" readOnly className={`${field} w-full`} />}
        </Box>
      </div>

      <div className="space-y-2 border-t border-white/8 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold"><Clock className="size-3.5 text-primary" />Horários de veiculação</span>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Veicular só em horários específicos
            <Switch on={!!h && hoursOk} disabled={!hoursOk} label="Horários de veiculação" onChange={(v) => upd({ hours: v ? { days: [0, 1, 2, 3, 4, 5, 6], startHour: 8, endHour: 22 } : undefined })} />
          </label>
        </div>
        {!hoursOk && <Selo tone="amber">Requer Orçamento vitalício e Data de término</Selo>}
        {h && hoursOk && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {DIAS.map((d, i) => (
              <label key={d} className="flex items-center gap-1.5">
                <input type="checkbox" checked={h.days.includes(i)} onChange={(e) => { const days = e.target.checked ? [...h.days, i].sort() : h.days.filter((x) => x !== i); if (days.length) upd({ hours: { ...h, days } }); }} /> {d}
              </label>
            ))}
            <label className="flex items-center gap-1.5">Das
              <Select aria-label="Hora inicial" className={`${field} w-20`} value={h.startHour} onChange={(e) => upd({ hours: { ...h, startHour: Number(e.target.value) } })}>{HORAS.slice(0, 24).map((x) => <option key={x} value={x}>{x}h</option>)}</Select>
            </label>
            <label className="flex items-center gap-1.5">às
              <Select aria-label="Hora final" className={`${field} w-20`} value={h.endHour} onChange={(e) => upd({ hours: { ...h, endHour: Number(e.target.value) } })}>{HORAS.slice(1).map((x) => <option key={x} value={x}>{x}h</option>)}</Select>
            </label>
            <span className="text-[11px] text-muted-foreground">No fuso de cada conta.</span>
          </div>
        )}
      </div>
    </Section>
  );
}
