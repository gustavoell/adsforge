"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { ArrowRight, CalendarClock, CalendarDays, CircleCheck, Clock, DollarSign, Globe, Hourglass, Info, TriangleAlert, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { agoraEm, MIN_DURACAO, minutos } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import type { Draft, StepProps } from "../types";
import { DataBotao, isoDia } from "./calendario";
import { field, InfoTip, Section, Switch } from "./ui";
import { Select } from "@/components/app/select";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const HORAS = Array.from({ length: 25 }, (_, h) => h);
const SP = "America/Sao_Paulo";
const HORAS_PADRAO = { days: [0, 1, 2, 3, 4, 5, 6], startHour: 8, endHour: 22 };
type Sch = NonNullable<Draft["schedule"]>;
// ISO (rascunho antigo) -> hora de parede "YYYY-MM-DDTHH:mm" na hora do navegador
const toLocal = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : undefined);
// sem tz = rascunho antigo com ISO: converte uma vez para hora de parede antes de editar
const normal = (sch: Sch = {}): Sch => (sch.tz ? sch : { ...sch, start: toLocal(sch.start), end: toLocal(sch.end), tz: "account" });
// término padrão da referência ao ligar: hoje + 7 dias às 23:59
const fimPadrao = () => { const d = new Date(); d.setDate(d.getDate() + 7); return `${isoDia(d)}T23:59`; };
export const comTermino = (sch?: Sch): Sch => { const c = normal(sch); return c.end ? c : { ...c, end: fimPadrao() }; };
// "2026-12-04T23:59" -> "04/12/26 23:59"
const linha = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(2, 4)} ${v.slice(11, 16)}`;
// linha "Agora" com segundos, como na referência
const segundos = (ms: number) => new Intl.DateTimeFormat("pt-BR", { second: "2-digit" }).format(ms).padStart(2, "0");
// "0h02" / "23h58"
const hm = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`;
// soma minutos a uma hora de parede
const somar = (v: string, min: number) => new Date(Date.parse(`${v}:00Z`) + min * 60000).toISOString().slice(0, 16);
const duracao = (min: number) => {
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60);
  const dd = d ? `${d} ${d === 1 ? "dia" : "dias"}` : "", hh = h ? `${h}h` : "";
  return dd && hh ? `${dd} e ${hh}` : dd || hh || `${Math.max(1, Math.round(min))} min`;
};

// rádio 16px com ponto cheio de 8px (cartões de opção da referência)
export const Bolinha = ({ on }: { on: boolean }) => <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors", on ? "border-primary" : "border-input")}>{on && <span className="size-2 rounded-full bg-primary" />}</span>;

const Hora = ({ value, onChange, disabled, label }: { value?: string; onChange: (v: string) => void; disabled?: boolean; label: string }) => (
  <input type="time" aria-label={label} disabled={disabled} value={value ?? ""} onChange={(e) => e.target.value && onChange(e.target.value)} className={cn(field, "h-9 w-[85px] bg-background px-2 text-xs [&::-webkit-calendar-picker-indicator]:hidden")} />
);

export function Agendamento({ cfg, set, contaTz }: Pick<StepProps, "cfg" | "set"> & { contaTz?: string | null }) {
  const ex = cfg.existingCampaign;
  const lifetime = cfg.budget?.type === "lifetime" || !!ex?.lifetime;
  const [now, setNow] = useState<number | null>(null); // só no cliente, evita diferença na hidratação
  const [dlg, setDlg] = useState(false);
  useEffect(() => { const t = () => setNow(Date.now()); const i = setInterval(t, 1000); const o = setTimeout(t, 0); return () => { clearInterval(i); clearTimeout(o); }; }, []);
  const cur = normal(cfg.schedule);
  const upd = (p: Partial<Sch>) => set({ schedule: { ...cur, ...p } });
  const endShown = lifetime || !!cur.end;
  const falta = [!lifetime && "Orçamento vitalício", !cur.end && "Data de término"].filter((x): x is string => !!x);
  const podeHoras = !ex || !!ex.lifetime; // campanha existente com orçamento diário não vira vitalício daqui
  const h = cur.hours;
  const hoje = now ? agoraEm(now).slice(0, 10) : undefined;
  const agoraConta = now ? agoraEm(now, cur.tz === "single" ? SP : contaTz) : undefined;
  const inicio = cur.start ?? agoraConta;
  const dur = cur.end && inicio ? minutos(inicio, cur.end) : 0;
  const curta = !!cur.end && !!inicio && dur < MIN_DURACAO; // a referência exige 24 h entre início e término
  const passou = !!cur.start && !!agoraConta && cur.start < agoraConta;
  const sugestao = inicio ? somar(inicio, MIN_DURACAO + 5) : undefined;
  const amanha = hoje ? somar(`${hoje}T00:00`, 1440).slice(0, 10) : undefined;
  // "Ativar e continuar": põe Vitalício, liga o término e liga os horários
  const ativar = () => { set({ budget: { ...(cfg.budget ?? { mode: "CBO" as const, amount: 0 }), type: "lifetime" }, schedule: { ...cur, end: cur.end ?? fimPadrao(), hours: h ?? HORAS_PADRAO } }); setDlg(false); };
  const diaHora = (v: string | undefined, campo: "start" | "end", t: string) => { const d = v?.slice(0, 10) ?? hoje; if (d) upd(campo === "start" ? { start: `${d}T${t}` } : { end: `${d}T${t}` }); };

  return (
    <Section title="Agendamento" icon={CalendarClock} iconClassName="size-4 text-foreground">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-sm font-medium"><Clock className="size-4 text-primary" />Programação</span>
          <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">Data de término
            <span className="inline-flex scale-90"><Switch on={endShown} disabled={lifetime} label="Data de término" onChange={(v) => upd(v ? { end: cur.end ?? fimPadrao() } : { end: undefined, hours: undefined })} /></span>
          </label>
        </div>
        {lifetime && <p className="text-[11px] text-muted-foreground">Com orçamento vitalício a data de término é obrigatória (o Facebook recusa conjuntos sem ela).</p>}
      </div>

      <div className="space-y-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">Modo de fuso horário<InfoTip text="Cada conta usa o fuso configurado no Facebook dela, o que preserva contas em fusos diferentes. O fuso do AdsForge sobrescreve isso e força o de São Paulo (America/Sao_Paulo) em todas as contas selecionadas." /></span>
        <div role="radiogroup" aria-label="Modo de fuso horário" className="grid gap-2 sm:grid-cols-2">
          {([["account", "Fuso de cada conta de anúncio"], ["single", "Fuso do AdsForge"]] as const).map(([v, t]) => (
            <button key={v} type="button" role="radio" aria-checked={cur.tz === v} onClick={() => upd({ tz: v })} className={cn("flex cursor-pointer items-start gap-2 rounded-[10px] border p-3 text-left transition-colors", cur.tz === v ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
              <Bolinha on={cur.tz === v} /><span className="text-sm font-medium">{t}</span>
            </button>
          ))}
        </div>
        {cur.tz === "single" && <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground/70"><Globe className="size-3" />Fuso horário: {SP}</p>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-[10px] bg-accent/30 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">Início<InfoTip text={"Com \"Agora\", a campanha entra em veiculação assim que o Facebook aprovar. Sem ele, escolha data e horário de início."} /></span>
            <button type="button" aria-pressed={!cur.start} onClick={() => upd({ start: cur.start || !amanha ? undefined : `${amanha}T00:01` })} className={cn("inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2 text-xs font-medium transition-colors", cur.start ? "border border-input bg-input/30 hover:bg-input/50" : "bg-primary text-primary-foreground hover:bg-primary/90")}><Zap className="size-3.5" />Agora</button>
          </div>
          <div className="flex gap-2">
            <DataBotao label="Data de início" value={cur.start?.slice(0, 10)} vazio="Agora" min={hoje} hoje={hoje} onChange={(d) => upd({ start: `${d}T${cur.start?.slice(11, 16) || "00:01"}` })} />
            <Hora label="Hora de início" value={cur.start?.slice(11, 16)} onChange={(t) => diaHora(cur.start, "start", t)} />
          </div>
        </div>
        <div className={cn("space-y-2 rounded-[10px] p-3 transition-opacity", endShown ? "bg-accent/30" : "bg-muted/30 opacity-50")}>
          <span className="block text-xs font-medium text-muted-foreground">Término</span>
          <div className="flex gap-2">
            <DataBotao label="Data de término" disabled={!endShown} value={cur.end?.slice(0, 10)} vazio={endShown ? "Selecione" : "Sem limite"} min={cur.start?.slice(0, 10) ?? hoje} hoje={hoje} onChange={(d) => upd({ end: `${d}T${cur.end?.slice(11, 16) || "23:59"}` })} />
            <Hora label="Hora de término" disabled={!endShown} value={cur.end?.slice(11, 16)} onChange={(t) => diaHora(cur.end, "end", t)} />
          </div>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-2 px-1 text-xs text-muted-foreground">
        <Info className="size-3.5 shrink-0" />
        <span className="font-medium text-foreground">{cur.start ? linha(cur.start) : "Agora"}</span>
        {!cur.start && <span>{now ? `${linha(agoraEm(now))}:${segundos(now)}` : "…"}</span>}
        {cur.end ? <span className="inline-flex items-center"><ArrowRight className="mx-1.5 size-3 text-primary" />{linha(cur.end)}</span> : <span className="text-amber-400">(contínuo)</span>}
      </p>
      {dur > 0 && !curta && (
        <div className="rounded-[10px] border border-primary/20 bg-primary/5 px-3 py-2 text-xs font-medium text-primary">
          <p className="flex items-center gap-2"><Hourglass className="size-4" />Duração: {duracao(dur)}</p>
          {passou && <p className="mt-1 text-[10px] font-normal text-muted-foreground">* O início já passou, e a campanha começará imediatamente.</p>}
        </div>
      )}
      {curta && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-amber-400">
          <div className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="text-sm font-medium">Duração mínima de 24 horas</p>
              <p className="text-xs">{dur <= 0 ? "O término está antes do início. Ajuste a data ou o horário de término." : `A janela configurada mede ${hm(dur)}; faltam ${hm(MIN_DURACAO - dur)} para o mínimo.`}</p>
            </div>
          </div>
          {sugestao && (
            <div className="flex items-center justify-between gap-2 border-t border-amber-400/20 pt-2 text-xs">
              <span><strong>Sugestão:</strong> {linha(sugestao).replace(" ", " às ")}</span>
              <Button type="button" variant="outline" size="sm" className="h-7 border-amber-400/40 bg-transparent text-xs font-medium text-amber-400 hover:bg-amber-400/10 hover:text-amber-400" onClick={() => upd({ end: sugestao })}>Aplicar</Button>
            </div>
          )}
        </div>
      )}
      {passou && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="text-sm font-medium">Esse horário já passou</p>
            <p className="text-xs opacity-80">O horário de início já passou em todas as contas selecionadas. Escolha um horário futuro ou a data de amanhã.</p>
          </div>
        </div>
      )}

      <div className="space-y-2 border-t border-white/8 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-medium"><Clock className="size-4 text-primary" />Horários de veiculação</span>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Veicular só em horários específicos
            <span className="inline-flex scale-90"><Switch on={!!h} disabled={!podeHoras && !h} label="Horários de veiculação" onChange={(v) => (!v ? upd({ hours: undefined }) : falta.length ? setDlg(true) : upd({ hours: HORAS_PADRAO }))} /></span>
          </label>
        </div>
        {!!falta.length && <button type="button" disabled={!podeHoras} onClick={() => setDlg(true)} className="inline-flex items-center gap-1.5 rounded-[8px] border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[11px] text-amber-400 transition-colors hover:bg-amber-400/15 disabled:cursor-not-allowed"><TriangleAlert className="size-3.5" />Requer {falta.join(" e ")}</button>}
        {h && !falta.length && (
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

      <AlertDialog.Root open={dlg} onOpenChange={setDlg}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-[10px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="space-y-2">
              <AlertDialog.Title className="text-lg font-semibold">Ativar agendamento por horários</AlertDialog.Title>
              <AlertDialog.Description className="text-sm text-muted-foreground">Veicular só em horários específicos exige que a campanha tenha estas configurações. Deseja ativá-las agora?</AlertDialog.Description>
            </div>
            <ul className="space-y-2 text-sm">
              {falta.map((f) => <li key={f} className="flex items-center gap-2">{f === "Data de término" ? <CalendarDays className="size-4 text-muted-foreground" /> : <DollarSign className="size-4 text-muted-foreground" />}{f}</li>)}
            </ul>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close render={<Button variant="outline" />}>Cancelar</AlertDialog.Close>
              <Button onClick={ativar}><CircleCheck />Ativar e continuar</Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </Section>
  );
}
