"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Dica } from "@/components/dica";
import { IconCalendar, IconChevronDown, IconChevronLeft, IconChevronRight, IconCopy, IconFilter, IconRefresh, IconX } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { BALDES, PERIODOS, rotuloStatus, type Balde, type Periodo } from "@/lib/campanhas";
import { cn } from "@/lib/utils";
import { caixa, Caixa } from "../criar-campanha/steps/account-picker";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MES_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MES_LONGO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const partes = (s: string) => { const [, m, d] = s.split("-"); return { m: Number(m) - 1, d }; };
// gatilho personalizado da referência: "dd MMM - dd MMM" (pt-BR)
const curto = (s: string) => { const p = partes(s); return `${p.d} ${MES_CURTO[p.m]}`; };

function Calendar({ ini, fim, onPick }: { ini: string | null; fim: string | null; onPick: (ini: string | null, fim: string | null) => void }) {
  const hoje = new Date();
  const [mes, setMes] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const dias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const vazios = mes.getDay();
  const limite = iso(hoje);
  // semanas inteiras com os dias dos meses vizinhos esmaecidos (showOutsideDays da referência)
  const casas = Math.ceil((vazios + dias) / 7) * 7;
  const pick = (d: string) => {
    if (!ini || fim) return onPick(d, null);
    const [a, b] = d < ini ? [d, ini] : [ini, d];
    onPick(a, b);
  };
  const nav = (n: number) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));
  return (
    <div className="rounded-md border border-border p-3">
      <div className="mb-2 flex items-center justify-between text-sm">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Mês anterior" onClick={() => nav(-1)}><IconChevronLeft /></Button>
        <span className="font-medium">{`${MES_LONGO[mes.getMonth()]} ${mes.getFullYear()}`}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Próximo mês" onClick={() => nav(1)}><IconChevronRight /></Button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
        {["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => <span key={d} className="text-muted-foreground">{d}</span>)}
        {Array.from({ length: casas }, (_, i) => {
          const dia = new Date(mes.getFullYear(), mes.getMonth(), i - vazios + 1);
          const d = iso(dia);
          const fora = dia.getMonth() !== mes.getMonth();
          const fut = d > limite;
          const sel = d === ini || d === fim;
          const dentro = ini && fim && d > ini && d < fim;
          return (
            <button key={d} type="button" disabled={fut} onClick={() => pick(d)}
              className={cn("size-8 text-sm", sel ? "rounded-md bg-primary text-primary-foreground" : dentro ? "bg-accent" : d === limite ? "rounded-md bg-accent text-accent-foreground" : "rounded-md hover:bg-accent",
                !sel && fora && "text-muted-foreground", fut && "text-muted-foreground/40 hover:bg-transparent")}>{dia.getDate()}</button>
          );
        })}
      </div>
    </div>
  );
}

export function PeriodPicker({ periodo, range, onPreset, onRange }: {
  periodo: Periodo; range: { since: string; until: string } | null; onPreset: (p: Periodo) => void; onRange: (de: string, ate: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [ini, setIni] = useState<string | null>(range?.since ?? null);
  const [fim, setFim] = useState<string | null>(range?.until ?? null);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<Button variant="outline" className="h-9 w-full justify-start gap-2 text-sm font-normal sm:w-auto sm:min-w-[160px]" />}>
        <IconCalendar className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{range ? `${curto(range.since)} - ${curto(range.until)}` : PERIODOS[periodo].gatilho}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup className={cn(caixa, "flex w-auto flex-col")}>
            <div className="space-y-2 border-b border-border p-3">
              <p className="text-sm font-medium">Período rápido</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(PERIODOS) as Periodo[]).map((p) => (
                  <Button key={p} type="button" size="sm" variant={!range && p === periodo ? "default" : "outline"} className="h-8 text-xs" onClick={() => { onPreset(p); setOpen(false); }}>{PERIODOS[p].rapido}</Button>
                ))}
              </div>
            </div>
            <div className="p-3">
              <p className="mb-2 text-sm font-medium">Personalizado</p>
              <Calendar ini={ini} fim={fim} onPick={(a, b) => { setIni(a); setFim(b); }} />
              {/* como a referência: só aplica no botão, depois de escolher início e fim */}
              {ini && fim && (
                <div className="mt-3 space-y-2">
                  <p className="text-center text-xs text-muted-foreground">{`${MES_EN[partes(ini).m]} ${partes(ini).d} - ${partes(fim).d} de ${MES_LONGO[partes(fim).m]}`}</p>
                  <Button type="button" size="sm" className="h-8 w-full text-xs" onClick={() => { onRange(ini, fim); setOpen(false); }}>Aplicar período</Button>
                </div>
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// bolinha + rótulo do status de veiculação (dica com a explicação, 300 ms como a referência)
export function Veiculacao({ b, dica = true }: { b: Balde; dica?: boolean }) {
  const x = BALDES.find((y) => y.id === b)!;
  const selo = (
    <span className={cn("inline-flex items-center gap-2", dica && "cursor-help")}>
      <span className={cn("inline-block size-2.5 rounded-full border-2", x.ponto)} />
      <span className="text-sm font-medium">{x.label}</span>
    </span>
  );
  return dica ? <Dica delay={300} text={x.dica} className="max-w-[260px] text-center">{selo}</Dica> : selo;
}

export function StatusFilter({ value, onChange }: { value: Balde[]; onChange: (v: Balde[]) => void }) {
  const ancora = useRef<number | null>(null); // base do Shift+clique
  const todos = value.length === BALDES.length;
  const nenhum = !value.length;
  const clique = (b: Balde, i: number, shift: boolean) => {
    const liga = !value.includes(b);
    if (shift && ancora.current != null && ancora.current !== i) {
      const [a, z] = ancora.current < i ? [ancora.current, i] : [i, ancora.current];
      const s = new Set(value);
      for (const x of BALDES.slice(a, z + 1)) if (liga) s.add(x.id); else s.delete(x.id);
      onChange(BALDES.filter((x) => s.has(x.id)).map((x) => x.id));
    } else onChange(liga ? BALDES.filter((x) => x.id === b || value.includes(x.id)).map((x) => x.id) : value.filter((x) => x !== b));
    ancora.current = i;
  };
  const link = "cursor-pointer text-[11px] text-primary hover:underline disabled:cursor-default disabled:no-underline disabled:opacity-50";
  return (
    <Popover.Root>
      <Popover.Trigger render={<Button variant="outline" className="h-9 w-full justify-between px-3 text-sm font-normal sm:w-[200px]" />}>
        <span className="flex min-w-0 items-center gap-2"><IconFilter className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{rotuloStatus(value)}</span></span>
        <IconChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup className={cn(caixa, "w-64")}>
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <p className="text-xs font-medium text-muted-foreground">Filtrar por status</p>
              <div className="flex items-center gap-2">
                <button type="button" className={link} disabled={todos} onClick={() => onChange(BALDES.map((b) => b.id))}>Selecionar todos</button>
                <span className="text-muted-foreground/40">·</span>
                <button type="button" className={link} disabled={nenhum} onClick={() => onChange([])}>Limpar</button>
              </div>
            </div>
            <div className="max-h-72 select-none overflow-y-auto py-1">
              {BALDES.map((b, i) => (
                <button key={b.id} type="button" role="checkbox" aria-checked={value.includes(b.id)} onClick={(e) => clique(b.id, i, e.shiftKey)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-accent/50">
                  <Caixa suave on={value.includes(b.id)} />
                  <Veiculacao b={b.id} dica={false} />
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// ícone que gira enquanto o servidor busca de novo na Meta
export function useAtualizar() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return { pending, atualizar: () => start(() => router.refresh()) };
}

export function AtualizarButton({ pending, atualizar }: ReturnType<typeof useAtualizar>) {
  return (
    <Dica text="Atualizar (busca dados frescos)">
      <Button type="button" variant="ghost" size="icon" className="size-9" aria-label="Atualizar" disabled={pending} onClick={atualizar}><IconRefresh className={cn("size-4", pending && "animate-spin")} /></Button>
    </Dica>
  );
}

export type Duplicacao = { id: string; quem: string; alvo: string; conta: string; ok: boolean; erro: string; quando: string };

// cada registro é a cópia síncrona de 1 campanha: um job de 1 item, já terminado (100%)
function DuplicacaoItem({ d }: { d: Duplicacao }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="rounded-md border border-border p-3 text-sm">
      <button type="button" className="flex w-full cursor-pointer items-center justify-between gap-2 text-left" aria-expanded={aberto} onClick={() => setAberto((x) => !x)}>
        <span className="flex items-center gap-1.5 font-medium"><IconChevronDown className={cn("size-3.5 transition-transform", aberto && "rotate-180")} />Campanhas</span>
        <span className="text-xs text-muted-foreground">{d.ok ? "Concluído" : "Falhou"}</span>
      </button>
      <div className="mt-2 flex items-center gap-2">
        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-primary/20"><div className="h-full w-full bg-primary" /></div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">1/1 cópias</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {new Date(d.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
          {!d.ok && <span className="ml-2 text-destructive">1 com erro</span>}
        </span>
      </div>
      {aberto && (
        <div className="mt-3 space-y-1.5 border-t border-border pt-3">
          <div className="rounded bg-muted/40 px-2 py-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium">{d.alvo}<span className="ml-1 text-muted-foreground">#1</span></span>
              <span className={cn("shrink-0", d.ok ? "text-muted-foreground" : "text-destructive")}>{d.ok ? "Criado" : "Falhou"}</span>
            </div>
            <div className="mt-0.5 space-y-0.5 text-muted-foreground">
              <div className="truncate">Origem: <span className="font-mono">{d.alvo}</span></div>
              {(d.conta || d.quem) && <div className="truncate">{[d.conta, d.quem].filter(Boolean).join(" · ")}</div>}
              {d.erro && <div className="text-destructive">{d.erro}</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function DuplicacoesButton({ itens }: { itens: Duplicacao[] }) {
  const { pending, atualizar } = useAtualizar();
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
              <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Sincronizar" disabled={pending} onClick={atualizar}><IconRefresh className={cn("size-4", pending && "animate-spin")} /></Button>
            </div>
          </div>
          <div className="mt-4 space-y-2 overflow-y-auto px-4 pb-4">
            {itens.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma duplicação ainda.</p>}
            {itens.map((d) => <DuplicacaoItem key={d.id} d={d} />)}
          </div>
          <Dialog.Close className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"><IconX className="size-4" /><span className="sr-only">Fechar</span></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
