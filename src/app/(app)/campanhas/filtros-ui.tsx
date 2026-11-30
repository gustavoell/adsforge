"use client";
import { CalendarDays, ChevronsUpDown, ChevronLeft, ChevronRight, Copy, RefreshCw, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PERIODS, type Period } from "@/lib/meta/manage";
import { cn } from "@/lib/utils";

const pop = "animate-in fade-in-0 zoom-in-95 absolute left-0 z-20 mt-1 rounded-xl border border-white/10 bg-popover p-3 text-popover-foreground shadow-lg duration-150";

// botão que abre um painel; fecha com clique fora ou Esc
function Popover({ label, children, panelClass, buttonClass }: { label: ReactNode; children: (close: () => void) => ReactNode; panelClass?: string; buttonClass?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button type="button" variant="outline" className={buttonClass} aria-expanded={open} onClick={() => setOpen(!open)}>{label}</Button>
      {open && <div className={cn(pop, panelClass)}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function AccountPicker({ contas, value, onChange }: { contas: { id: string; name: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState("");
  const vis = contas.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <Popover panelClass="w-72" buttonClass="h-[42px] w-[280px] justify-start" label={<><span className="text-left">{value.length ? `${value.length} ${value.length === 1 ? "conta" : "contas"}` : "Selecionar contas"}</span><ChevronsUpDown className="ml-auto opacity-60" /></>}>
      {() => (
        <div>
          <label className="relative block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar conta" aria-label="Buscar conta" className="h-8 w-full rounded-lg border border-input bg-secondary pl-8 pr-2 text-sm outline-none focus-visible:border-ring" />
          </label>
          <div className="mt-2 max-h-60 overflow-y-auto">
            {vis.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <input type="checkbox" checked={value.includes(c.id)} onChange={() => toggle(c.id)} /><span className="truncate">{c.name}</span>
              </label>
            ))}
            {!vis.length && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nenhuma conta encontrada.</p>}
          </div>
          {value.length > 0 && <button type="button" className="mt-2 px-2 text-xs text-muted-foreground hover:underline" onClick={() => onChange([])}>Limpar seleção</button>}
        </div>
      )}
    </Popover>
  );
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const br = (s: string) => s.split("-").reverse().join("/");

function Calendar({ onPick }: { onPick: (de: string, ate: string) => void }) {
  const hoje = new Date();
  const [mes, setMes] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [ini, setIni] = useState<string | null>(null);
  const [fim, setFim] = useState<string | null>(null);
  const dias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const vazios = mes.getDay();
  const limite = iso(hoje);
  const pick = (d: string) => {
    if (!ini || fim) { setIni(d); setFim(null); return; }
    const [a, b] = d < ini ? [d, ini] : [ini, d];
    setIni(a); setFim(b); onPick(a, b);
  };
  const nav = (n: number) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-sm">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Mês anterior" onClick={() => nav(-1)}><ChevronLeft /></Button>
        <span className="font-medium first-letter:uppercase">{mes.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Próximo mês" onClick={() => nav(1)}><ChevronRight /></Button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
        {["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => <span key={d} className="text-subtle-foreground">{d}</span>)}
        {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} />)}
        {Array.from({ length: dias }, (_, i) => {
          const d = iso(new Date(mes.getFullYear(), mes.getMonth(), i + 1));
          const fut = d > limite;
          const sel = d === ini || d === fim;
          const dentro = ini && fim && d > ini && d < fim;
          return (
            <button key={d} type="button" disabled={fut} onClick={() => pick(d)}
              className={cn("h-8 text-sm", sel ? "rounded-md bg-primary text-primary-foreground" : dentro ? "bg-primary/20" : "rounded-md hover:bg-muted", fut && "text-muted-foreground/40 hover:bg-transparent")}>{i + 1}</button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{ini ? (fim ? `${br(ini)} a ${br(fim)}` : `Início ${br(ini)}; escolha o fim`) : "Escolha o início e o fim"}</p>
    </div>
  );
}

export function PeriodPicker({ periodo, range, onPreset, onRange }: {
  periodo: Period; range: { since: string; until: string } | null; onPreset: (p: Period) => void; onRange: (de: string, ate: string) => void;
}) {
  return (
    <Popover panelClass="w-72" buttonClass="w-[160px] justify-start" label={<><CalendarDays /><span>{range ? `${br(range.since)} a ${br(range.until)}` : PERIODS[periodo].label}</span></>}>
      {(close) => (
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Período rápido</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(PERIODS) as Period[]).map((p) => (
                <Button key={p} type="button" size="sm" variant={!range && p === periodo ? "default" : "outline"} onClick={() => { onPreset(p); close(); }}>{PERIODS[p].label}</Button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Personalizado</p>
            <Calendar onPick={(a, b) => { onRange(a, b); close(); }} />
          </div>
        </div>
      )}
    </Popover>
  );
}

export type Duplicacao = { id: string; quem: string; alvo: string; conta: string; ok: boolean; erro: string; quando: string };

export function DuplicacoesButton({ itens }: { itens: Duplicacao[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  return (
    <>
      <Button type="button" variant="outline" className="h-7 text-xs" onClick={() => setOpen(true)}><Copy className="size-3.5" /> Duplicações</Button>
      <Button type="button" variant="ghost" size="icon" title="Atualizar" aria-label="Atualizar" onClick={() => router.refresh()}><RefreshCw /></Button>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <aside role="dialog" aria-modal="true" aria-label="Duplicações" className="animate-in slide-in-from-right flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-xl duration-200">
            <header className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold">Duplicações</h2>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Fechar" onClick={() => setOpen(false)}><X /></Button>
            </header>
            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {itens.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma duplicação ainda.</p>}
              {itens.map((d) => (
                <div key={d.id} className="rounded-xl border border-border bg-muted/30 p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">Campanha {d.alvo}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs", d.ok ? "bg-primary/15" : "bg-destructive/10 text-destructive")}>{d.ok ? "Concluída" : "Falhou"}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{[d.conta, d.quem, new Date(d.quando).toLocaleString("pt-BR")].filter(Boolean).join(" • ")}</p>
                  {d.erro && <p className="mt-1 text-xs text-destructive">{d.erro}</p>}
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
