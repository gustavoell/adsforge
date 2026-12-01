"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { ArrowRight, Globe } from "lucide-react";
import { IconAlertTriangle, IconBolt, IconCalendarClock, IconCalendarDue, IconCircleCheck, IconClock, IconCurrencyDollar, IconHourglass, IconInfoCircle } from "@/components/icons/tabler";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { agoraEm, MIN_DURACAO, minutos } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import type { Draft, StepProps } from "../types";
import { DataBotao, isoDia } from "./calendario";
import { field, InfoTip, Section, Switch } from "./ui";
import { Select } from "@/components/app/select";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const HORAS = Array.from({ length: 24 }, (_, h) => h);
const TODAS = Array.from({ length: 168 }, (_, c) => c);
const ROTULO: Record<number, string> = { 0: "12am", 6: "6am", 12: "12pm", 18: "6pm" };
type Sch = NonNullable<Draft["schedule"]>;
type Horas = NonNullable<Sch["hours"]>;
// como na referência: a grade começa vazia, no fuso do espectador
const HORAS_PADRAO: Horas = { tz: "USER", blocks: [] };
// ISO (rascunho antigo) -> hora de parede "YYYY-MM-DDTHH:mm" na hora do navegador
const toLocal = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : undefined);
// sem tz = rascunho antigo com ISO: converte uma vez para hora de parede antes de editar
const normal = (sch: Sch = {}): Sch => {
  const s: Sch = sch.tz ? sch : { ...sch, start: toLocal(sch.start), end: toLocal(sch.end), tz: "account" };
  // horários antigos eram um bloco só ({days,startHour,endHour}, no fuso da conta): viram a lista de blocos
  return s.hours && !s.hours.blocks ? { ...s, hours: { tz: "ADVERTISER", blocks: [s.hours as unknown as Horas["blocks"][number]] } } : s;
};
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
// grade 7×24: cada célula é dia*24 + hora (0 = Dom 0h)
const celulas = (h: Horas) => new Set(h.blocks.flatMap((b) => b.days.flatMap((d) => HORAS.slice(b.startHour, b.endHour).map((x) => d * 24 + x))));
// células -> blocos: horas seguidas de cada dia viram uma faixa e faixas iguais juntam os dias (o adset_schedule que a referência envia)
const blocos = (on: Set<number>) => {
  const m = new Map<string, Horas["blocks"][number]>();
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) {
    if (!on.has(d * 24 + h) || (h > 0 && on.has(d * 24 + h - 1))) continue;
    let fim = h + 1;
    while (fim < 24 && on.has(d * 24 + fim)) fim++;
    const b = m.get(`${h}-${fim}`);
    if (b) b.days.push(d); else m.set(`${h}-${fim}`, { days: [d], startHour: h, endHour: fim });
  }
  return [...m.values()];
};

// rádio 16px da referência: borda e fundo de campo sempre; o escolhido só ganha o ponto azul de 8px; com o rádio (`group`) focado pelo teclado, borda e anel nele
export const Bolinha = ({ on }: { on: boolean }) => <span aria-hidden className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30 shadow-xs group-focus-visible:border-ring group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50">{on && <span className="size-2 rounded-full bg-primary" />}</span>;

const Hora = ({ value, onChange, disabled, label }: { value?: string; onChange: (v: string) => void; disabled?: boolean; label: string }) => (
  <input type="time" aria-label={label} disabled={disabled} value={value ?? ""} onChange={(e) => e.target.value && onChange(e.target.value)} className={cn(field, "w-[75px] cursor-text sm:w-[85px] [&::-webkit-calendar-picker-indicator]:hidden")} />
);

// grade de horários da referência: clicar alterna a célula, arrastar pinta, o dia alterna a linha e "Todos os dias" alterna tudo
function Grade({ value, onChange }: { value: Horas; onChange: (h: Horas) => void }) {
  const on = celulas(value);
  // pintando: valor aplicado e células acumuladas (eventos seguidos não esperam o próximo render)
  const arrasto = useRef<{ v: boolean; s: Set<number> } | null>(null);
  const grava = (s: Set<number>) => onChange({ ...value, blocks: blocos(s) });
  // liga tudo se faltar alguma célula; com todas ligadas, desliga
  const alterna = (cs: number[]) => { const v = cs.some((c) => !on.has(c)), s = new Set(on); for (const c of cs) if (v) s.add(c); else s.delete(c); grava(s); };
  const pinta = (c: number) => { const a = arrasto.current; if (!a || a.s.has(c) === a.v) return; if (a.v) a.s.add(c); else a.s.delete(c); grava(a.s); };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => alterna(TODAS)} className="cursor-pointer rounded-md border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">Todos os dias</button>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <div className="min-w-[760px] select-none p-2">
          <div className="flex">
            <div aria-hidden className="w-12 shrink-0" />
            <div className="flex flex-1">{HORAS.map((x) => <div key={x} className="flex-1 text-center text-[10px] font-medium text-muted-foreground">{ROTULO[x] ?? ""}</div>)}</div>
          </div>
          {DIAS.map((d, i) => (
            <div key={d} className="flex items-center">
              <button type="button" title={`Ligar/desligar ${d} inteiro`} onClick={() => alterna(HORAS.map((x) => i * 24 + x))} className="w-12 shrink-0 cursor-pointer py-1 pr-2 text-right text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">{d}</button>
              <div className="flex flex-1">
                {HORAS.map((x) => {
                  const c = i * 24 + x, ligada = on.has(c);
                  return (
                    <button
                      key={x} type="button" aria-pressed={ligada} aria-label={`${d} ${x}h`} title={`${d} ${String(x).padStart(2, "0")}:00`}
                      // soltar o botão em qualquer lugar encerra o arrasto: um arrasto que começa fora das células não reaproveita o Set velho
                      onMouseDown={(e) => { if (e.button) return; arrasto.current = { v: !ligada, s: new Set(on) }; window.addEventListener("mouseup", () => { arrasto.current = null; }, { once: true }); pinta(c); }}
                      // botão solto fora da grade: para de pintar
                      onMouseEnter={(e) => { if (e.buttons & 1) pinta(c); else arrasto.current = null; }}
                      // teclado (Enter/Espaço) chega como clique sem detail; o mouse já alternou no mousedown
                      onClick={(e) => { if (!e.detail) alterna([c]); }}
                      className={cn("h-6 flex-1 cursor-pointer border-r border-b border-border/40 transition-colors", x % 6 === 0 && "border-l border-l-border", ligada ? "bg-primary hover:bg-primary/90" : "bg-muted/30 hover:bg-primary/20")}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      {!on.size && <div className="flex items-center gap-2 px-1 text-xs text-[#fbbf24]"><IconInfoCircle className="size-3.5 shrink-0" /><span>Selecione ao menos um horário.</span></div>}
    </>
  );
}

// fusoMembro: o "Fuso do AdsForge" é o das Configurações do membro (padrão São Paulo)
export function Agendamento({ cfg, set, contaTz, fusoMembro }: Pick<StepProps, "cfg" | "set"> & { contaTz?: string | null; fusoMembro: string }) {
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
  // como na referência: Diário ou término desligado tiram os horários, mas "Ativar e continuar" volta com a última grade; só a chave zera
  // shortcut: a grade guardada some ao sair do passo; guardar no rascunho se precisar sobreviver à troca de passo
  const ultima = useRef<Horas | undefined>(undefined);
  useEffect(() => { if (h) ultima.current = h; }, [h]);
  const hoje = now ? agoraEm(now).slice(0, 10) : undefined;
  const agoraConta = now ? agoraEm(now, cur.tz === "single" ? fusoMembro : contaTz) : undefined;
  const inicio = cur.start ?? agoraConta;
  const dur = cur.end && inicio ? minutos(inicio, cur.end) : 0;
  const curta = !!cur.end && !!inicio && dur < MIN_DURACAO; // a referência exige 24 h entre início e término
  const passou = !!cur.start && !!agoraConta && cur.start < agoraConta;
  const sugestao = inicio ? somar(inicio, MIN_DURACAO + 5) : undefined;
  const amanha = hoje ? somar(`${hoje}T00:00`, 1440).slice(0, 10) : undefined;
  // "Ativar e continuar": põe Vitalício, liga o término e liga os horários
  const ativar = () => { set({ budget: { ...(cfg.budget ?? { mode: "CBO" as const, amount: 0 }), type: "lifetime" }, schedule: { ...cur, end: cur.end ?? fimPadrao(), hours: h ?? ultima.current ?? HORAS_PADRAO } }); setDlg(false); };
  const diaHora = (v: string | undefined, campo: "start" | "end", t: string) => { const d = v?.slice(0, 10) ?? hoje; if (d) upd(campo === "start" ? { start: `${d}T${t}` } : { end: `${d}T${t}` }); };

  return (
    <Section title="Agendamento" icon={IconCalendarClock} iconClassName="size-4 text-foreground">
      {/* a referência separa os blocos do agendamento por 16px (a Section usa 12) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm font-medium"><IconClock className="size-4 text-primary" />Programação</span>
          {/* rótulo solto como na referência: só a chave liga/desliga */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Data de término</span>
            <span className="inline-flex scale-90"><Switch on={endShown} disabled={lifetime} label="Data de término" onChange={(v) => upd(v ? { end: cur.end ?? fimPadrao() } : { end: undefined, hours: undefined })} /></span>
          </div>
        </div>
        {lifetime && <p className="text-[11px] leading-snug text-muted-foreground">Com orçamento vitalício a data de término é obrigatória (o Facebook recusa conjuntos sem ela).</p>}

        <div className="space-y-2">
          <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">Modo de fuso horário<InfoTip text="Cada conta usa o fuso configurado no Facebook dela, o que preserva contas em fusos diferentes. O fuso do AdsForge sobrescreve isso e força o fuso das suas Configurações (padrão São Paulo) em todas as contas selecionadas." label="Modo de fuso horário" /></span>
          <div role="radiogroup" aria-label="Modo de fuso horário" className="grid gap-2 sm:grid-cols-2">
            {([["account", "Fuso de cada conta de anúncio"], ["single", "Fuso do AdsForge"]] as const).map(([v, t]) => (
              // como o RadioGroup da referência: uma parada de Tab (a opção marcada) e as setas marcam e focam a outra
              <button key={v} type="button" role="radio" aria-checked={cur.tz === v} tabIndex={cur.tz === v ? 0 : -1} onClick={() => upd({ tz: v })}
                onKeyDown={(e) => { if (!e.key.startsWith("Arrow")) return; e.preventDefault(); upd({ tz: v === "account" ? "single" : "account" }); ((e.currentTarget.nextElementSibling ?? e.currentTarget.previousElementSibling) as HTMLElement | null)?.focus(); }}
                className={cn("group flex cursor-pointer items-start gap-2 rounded-[10px] border p-3 text-left outline-none transition-colors", cur.tz === v ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
                <Bolinha on={cur.tz === v} /><span className="text-sm font-medium">{t}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <div className="space-y-2 rounded-[10px] bg-accent/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">Início<InfoTip text={"Com \"Agora\", a campanha entra em veiculação assim que o Facebook aprovar. Sem ele, escolha data e horário de início."} label="Início" /></span>
              <button type="button" aria-pressed={!cur.start} onClick={() => upd({ start: cur.start || !amanha ? undefined : `${amanha}T00:01` })} className={cn("inline-flex h-7 cursor-pointer items-center gap-1 rounded-[8px] px-2.5 text-xs font-medium outline-none transition-[color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50", cur.start ? "border border-input bg-input/30 shadow-xs hover:bg-input/50" : "bg-primary text-primary-foreground hover:bg-primary/90")}><IconBolt className="size-3.5" />Agora</button>
            </div>
            <div className="flex gap-2">
              <DataBotao label="Início" value={cur.start?.slice(0, 10)} vazio="Agora" min={hoje} hoje={hoje} onChange={(d) => upd({ start: `${d}T${cur.start?.slice(11, 16) || "00:01"}` })} />
              <Hora label="Horário de início" value={cur.start?.slice(11, 16)} onChange={(t) => diaHora(cur.start, "start", t)} />
            </div>
          </div>
          <div className={cn("space-y-2 rounded-[10px] p-3 transition-all", endShown ? "bg-accent/30" : "bg-muted/30 opacity-50")}>
            <span className="block text-xs font-medium text-muted-foreground">Término</span>
            {/* como na referência: o 1º dia permitido é o do início, ou o dia seguinte no fuso da conta com "Agora" (24 h mínimas) */}
            <div className="flex gap-2">
              <DataBotao label="Data de término" disabled={!endShown} value={cur.end?.slice(0, 10)} vazio={endShown ? "Selecione" : "Sem limite"} min={cur.start?.slice(0, 10) ?? (agoraConta && somar(agoraConta, 1440).slice(0, 10))} hoje={hoje} onChange={(d) => upd({ end: `${d}T${cur.end?.slice(11, 16) || "23:59"}` })} />
              <Hora label="Hora de término" disabled={!endShown} value={cur.end?.slice(11, 16)} onChange={(t) => diaHora(cur.end, "end", t)} />
            </div>
          </div>
        </div>

        {dur > 0 && !curta && (
          <div className="flex items-center gap-2 rounded-[10px] border border-primary/20 bg-primary/5 px-3 py-2">
            <IconHourglass className="size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-primary">Duração: {duracao(dur)}</p>
              {passou && <p className="text-[10px] text-muted-foreground">* O início já passou, e a campanha começará imediatamente.</p>}
            </div>
          </div>
        )}
        {curta && (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border border-[#fbbf24]/30 bg-[#fbbf24]/10 p-3 text-[#fbbf24]">
            <div className="flex items-start gap-2">
              <IconAlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="text-sm font-medium">Duração mínima de 24 horas</p>
                <p className="text-xs">{dur <= 0 ? "O término está antes do início. Ajuste a data ou o horário de término." : `A janela configurada mede ${hm(dur)}; faltam ${hm(MIN_DURACAO - dur)} para o mínimo.`}</p>
              </div>
            </div>
            {sugestao && (
              <div className="flex items-center justify-between gap-2 border-t border-[#fbbf24]/20 pt-2 text-xs">
                <span><strong>Sugestão:</strong> {linha(sugestao).replace(" ", " às ")}</span>
                <Button type="button" variant="outline" size="sm" className="h-7 border-[#fbbf24]/40 bg-transparent text-xs font-medium text-[#fbbf24] hover:bg-[#fbbf24]/10 hover:text-[#fbbf24]" onClick={() => upd({ end: sugestao })}>Aplicar</Button>
              </div>
            )}
          </div>
        )}
        {passou && (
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
            {cur.start ? linha(cur.start) : <><span className="font-medium text-foreground">Agora</span> {now ? `${linha(agoraEm(now))}:${segundos(now)}` : "…"}</>}
            {cur.end ? <><ArrowRight className="mx-1.5 inline size-3 text-primary" />{linha(cur.end)}</> : <span className="ml-1 text-[#fbbf24]">(contínuo)</span>}
          </span>
        </div>
        {cur.tz === "single" && <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground/70"><Globe className="size-3 shrink-0" />Fuso horário: {fusoMembro}</p>}

        <div className="space-y-4 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-medium"><IconClock className="size-4 text-primary" />Horários de veiculação</span>
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">Veicular só em horários específicos
              <span className="inline-flex scale-90"><Switch on={!!h} disabled={!podeHoras && !h} label="Veicular só em horários específicos" onChange={(v) => { ultima.current = undefined; if (!v) upd({ hours: undefined }); else if (falta.length) setDlg(true); else upd({ hours: HORAS_PADRAO }); }} /></span>
            </label>
          </div>
          {!!falta.length && (
            <button type="button" disabled={!podeHoras} onClick={() => setDlg(true)} className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#fbbf24]/30 bg-[#fbbf24]/10 px-2 py-1 text-left text-[#fbbf24] transition-colors hover:bg-[#fbbf24]/20 disabled:cursor-not-allowed">
              <IconAlertTriangle className="size-3.5 shrink-0" /><span className="min-w-0 text-[11px] leading-snug">Requer {falta.join(" e ")}</span>
            </button>
          )}
          {h && !falta.length && (
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-muted-foreground">Fuso horário dos horários</span>
                <div className="relative w-full sm:w-[280px]">
                  <Globe className="pointer-events-none absolute left-[13px] top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Select aria-label="Fuso horário dos horários" value={h.tz} onChange={(e) => upd({ hours: { ...h, tz: e.target.value as Horas["tz"] } })} className={cn(field, "w-full pl-9")}>
                    <option value="USER">Fuso do espectador</option>
                    <option value="ADVERTISER">Fuso da conta de anúncio</option>
                  </Select>
                </div>
              </div>
              <Grade value={h} onChange={(hours) => upd({ hours })} />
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
              {/* como na referência, a lista do que falta fica dentro da descrição */}
              <AlertDialog.Description render={<div />} className="space-y-3 text-sm text-muted-foreground">
                <span className="block">Veicular só em horários específicos exige que a campanha tenha estas configurações. Deseja ativá-las agora?</span>
                <ul className="space-y-1.5">
                  {falta.map((f) => <li key={f} className="flex items-center gap-2 text-sm text-foreground">{f === "Data de término" ? <IconCalendarDue className="size-4 shrink-0 text-primary" /> : <IconCurrencyDollar className="size-4 shrink-0 text-primary" />}{f}</li>)}
                </ul>
              </AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close render={<Button variant="outline" className="px-4" />}>Cancelar</AlertDialog.Close>
              <Button onClick={ativar}><IconCircleCheck className="mr-1.5" />Ativar e continuar</Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </Section>
  );
}
