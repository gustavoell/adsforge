"use client";
import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { StepProps } from "../types";
import { field, Field, RadioCard, Section, Switch } from "./ui";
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
  // sem tz = rascunho antigo com ISO: converte uma vez para hora de parede antes de editar
  const cur = sch.tz ? sch : { ...sch, start: toLocal(sch.start), end: toLocal(sch.end), tz: "account" as const };
  const upd = (p: Partial<typeof sch>) => set({ schedule: { ...cur, ...p } });
  const endShown = endOn || lifetime || !!sch.end;
  const hoursOk = lifetime && !!sch.end;
  const h = sch.hours;

  return (
    <Section title="Agendamento" icon={CalendarClock}>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 px-3 py-2.5">
        <span className="text-[14px] font-medium">Data de término{lifetime && <span className="ml-2 text-[11px] font-normal text-muted-foreground">obrigatória com orçamento total</span>}</span>
        <Switch on={endShown} disabled={lifetime} label="Data de término" onChange={(v) => { setEndOn(v); if (!v) upd({ end: undefined, hours: undefined }); }} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <span className="text-xs font-medium">Início</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant={startDate ? "outline" : "default"} onClick={() => { setStartDate(false); upd({ start: undefined }); }}>Agora</Button>
            <Button type="button" size="sm" variant={startDate ? "default" : "outline"} onClick={() => setStartDate(true)}>Data e hora</Button>
          </div>
          {startDate && <input type="datetime-local" aria-label="Início" className={`${field} w-full`} value={cur.start ?? ""} onChange={(e) => upd({ start: e.target.value || undefined })} />}
        </div>
        {endShown && (
          <Field label="Término"><input type="datetime-local" className={`${field} w-full`} value={cur.end ?? ""} onChange={(e) => upd({ end: e.target.value || undefined })} /></Field>
        )}
      </div>

      {(startDate || endShown) && (
        <div className="space-y-1.5">
          <span className="text-xs font-medium">Fuso horário</span>
          <div role="radiogroup" aria-label="Fuso horário" className="grid gap-2 sm:grid-cols-2">
            <RadioCard on={cur.tz === "account"} onClick={() => upd({ tz: "account" })} title="Fuso de cada conta" text="A mesma hora de parede vale no fuso de cada conta." />
            <RadioCard on={cur.tz === "single"} onClick={() => upd({ tz: "single" })} title="Fuso único" text="Horário de Brasília (America/Sao_Paulo) em todas as contas." />
          </div>
        </div>
      )}

      <div className="space-y-2 rounded-lg border border-white/10 px-3 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-[14px] font-medium">Horários de veiculação</span>
            {!hoursOk && <p className="text-xs text-muted-foreground">Requer orçamento total e data de término</p>}
          </div>
          <Switch on={!!h && hoursOk} disabled={!hoursOk} label="Horários de veiculação" onChange={(v) => upd({ hours: v ? { days: [0, 1, 2, 3, 4, 5, 6], startHour: 8, endHour: 22 } : undefined })} />
        </div>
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
