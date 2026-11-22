"use client";
import { ChevronDown, ChevronRight, Radar, Search, Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { filtrarContas, SITUACAO_LABEL, type ContaAlvo, type Situacao } from "./pixel-rules";
import { CompartilharPixel, FiltroBm, type Alvo, type Tipo } from "./compartilhar";

export type PixelRow = { key: string; id: string; name: string; account: string; accountId: string };
type Pixel = { id: string; name: string; contas: { name: string; id: string }[] };

const SELO: Record<Situacao, string> = { recebendo: "bg-emerald-500/15 text-emerald-400", parado: "bg-amber-500/15 text-amber-400", nunca: "bg-muted text-muted-foreground" };
const COLS = "grid-cols-[minmax(0,1fr)_170px_150px_140px]";

// um pixel pode estar em várias contas: a lista agrupa por pixel e mostra "onde está"
export function PixelsView({ rows, contas, situacao, dono }: { rows: PixelRow[]; contas: ContaAlvo[]; situacao: Record<string, Situacao>; dono: boolean }) {
  const [aba, setAba] = useState<"pixels" | "contas">("pixels");
  const [q, setQ] = useState("");
  const [conta, setConta] = useState("");
  const [ordem, setOrdem] = useState<"nome" | "contas">("nome");
  const [aberto, setAberto] = useState<string | null>(null);
  const [bm, setBm] = useState("");
  const [soAtivas, setSoAtivas] = useState(false);
  const [alvo, setAlvo] = useState<Alvo | null>(null);

  const todos = useMemo(() => {
    const m = new Map<string, Pixel>();
    for (const r of rows) {
      const p = m.get(r.id) ?? { id: r.id, name: r.name, contas: [] };
      p.contas.push({ name: r.account, id: r.accountId });
      m.set(r.id, p);
    }
    return [...m.values()];
  }, [rows]);
  const nomesContas = useMemo(() => [...new Set(rows.map((r) => r.account))].sort(), [rows]);
  const pixels = useMemo(() => {
    const t = q.trim().toLowerCase();
    return todos
      .filter((p) => (!conta || p.contas.some((c) => c.name === conta)) && (!t || p.name.toLowerCase().includes(t) || p.id.includes(t) || p.contas.some((c) => c.name.toLowerCase().includes(t))))
      .sort((a, b) => (ordem === "nome" ? a.name.localeCompare(b.name) : b.contas.length - a.contas.length));
  }, [todos, q, conta, ordem]);

  // pixels de cada conta (id sem act_) e contas de cada pixel
  const pixelsDaConta = useMemo(() => {
    const m = new Map<string, { id: string; name: string }[]>();
    for (const r of rows) m.set(r.accountId, [...(m.get(r.accountId) ?? []), { id: r.id, name: r.name }]);
    return m;
  }, [rows]);
  const bms = useMemo(() => [...new Map(contas.filter((c) => c.bmId).map((c) => [c.bmId!, c.bmName ?? c.bmId!])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [contas]);
  const contasVisiveis = useMemo(() => filtrarContas(contas, { q, bm, soAtivas, esconder: false, jaTem: new Set() }), [contas, q, bm, soAtivas]);

  const abrir = (tipo: Tipo, pixelId: string | null, marcadas: string[] = []) => setAlvo({ tipo, pixelId, marcadas });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="inline-flex gap-1 rounded-[10px] bg-muted p-[3px]">
          {([["pixels", "Pixels", todos.length], ["contas", "Contas", contas.length]] as const).map(([id, label, n]) => (
            <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)} className={cn("flex h-[29px] items-center rounded-[8px] px-3 text-[14px] font-medium transition-colors", aba === id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {label} <span className="ml-1.5 text-[11px] tabular-nums">{n}</span>
            </button>
          ))}
        </div>
        <label className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={aba === "pixels" ? "Pixel, ID ou conta" : "Conta, BM ou ID"} aria-label="Buscar" className={cn(selectClass, "w-full pl-9")} />
        </label>
        {aba === "pixels" ? (
          <>
            <select aria-label="Conta" className={selectClass} value={conta} onChange={(e) => setConta(e.target.value)}>
              <option value="">Todas as contas</option>
              {nomesContas.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Ordem" className={selectClass} value={ordem} onChange={(e) => setOrdem(e.target.value as "nome" | "contas")}>
              <option value="nome">Ordem: nome</option>
              <option value="contas">Ordem: mais contas</option>
            </select>
          </>
        ) : (
          <>
            <select aria-label="Situação da conta" className={selectClass} value={soAtivas ? "ativas" : ""} onChange={(e) => setSoAtivas(e.target.value === "ativas")}>
              <option value="">Todas</option>
              <option value="ativas">Ativas</option>
            </select>
            <FiltroBm bms={bms} value={bm} onChange={setBm} />
          </>
        )}
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <h1 className="sr-only">Pixels</h1>
        {aba === "pixels" ? (
          <>
            <div className={cn("grid border-b border-border px-5 py-2.5 text-[12px] font-medium text-muted-foreground", COLS)}>
              <span>Pixel</span><span>Situação</span><span>Onde está</span><span />
            </div>
            {pixels.map((p) => (
              <div key={p.id} className="border-b border-border last:border-0">
                <div className={cn("grid items-center px-5 py-3 transition-colors hover:bg-secondary", COLS)}>
                  <button type="button" aria-expanded={aberto === p.id} onClick={() => setAberto(aberto === p.id ? null : p.id)} className="flex min-w-0 items-center gap-2 text-left">
                    <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", aberto === p.id && "rotate-90")} />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold">{p.name}</span>
                      <span className="block font-mono text-[11px] text-subtle-foreground">ID {p.id}</span>
                    </span>
                  </button>
                  <span>{situacao[p.id] && <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px]", SELO[situacao[p.id]])}><span className="size-1.5 rounded-full bg-current" />{SITUACAO_LABEL[situacao[p.id]]}</span>}</span>
                  <span className="text-[13px] text-muted-foreground">{p.contas.length} {p.contas.length === 1 ? "conta" : "contas"}</span>
                  <span className="flex justify-end">{dono && <MenuCompartilhar onPick={(t) => abrir(t, p.id)} />}</span>
                </div>
                {aberto === p.id && (
                  <ul className="animate-in fade-in-0 slide-in-from-top-1 space-y-1 bg-background/50 px-11 py-3 duration-150">
                    {p.contas.map((c) => (
                      <li key={c.id} className="flex items-center justify-between text-[13px]"><span>{c.name}</span><span className="font-mono text-[11px] text-subtle-foreground">act_{c.id}</span></li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {!pixels.length && (
              <div className="p-6">
                <EmptyState icon={Radar} title={rows.length ? "Nada encontrado" : "Nenhum pixel ainda"} text={rows.length ? "Ajuste a busca ou os filtros." : "Os pixels aparecem aqui depois de sincronizar os perfis."} />
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)_220px_200px_140px] border-b border-border px-5 py-2.5 text-[12px] font-medium text-muted-foreground">
              <span>Conta</span><span>BM</span><span>Pixels</span><span />
            </div>
            {contasVisiveis.map((c) => {
              const px = pixelsDaConta.get(c.fb) ?? [];
              return (
                <div key={c.fb} className="grid grid-cols-[minmax(0,1fr)_220px_200px_140px] items-center border-b border-border px-5 py-3 last:border-0 hover:bg-secondary">
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">{c.name}</span>
                    <span className="block font-mono text-[11px] text-subtle-foreground">act_{c.fb}</span>
                  </span>
                  <span className="truncate text-[13px] text-muted-foreground">{c.bmName ?? "Sem BM"}</span>
                  <span className="truncate text-[13px]" title={px.map((p) => p.name).join(", ")}>
                    {px.length ? `${px.length} ${px.length === 1 ? "pixel" : "pixels"}` : <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] text-muted-foreground">Sem pixel</span>}
                  </span>
                  <span className="flex justify-end">
                    {dono && !!todos.length && <Button variant="outline" size="sm" onClick={() => abrir("contas", null, [c.fb])}><Share2 /> Compartilhar</Button>}
                  </span>
                </div>
              );
            })}
            {!contasVisiveis.length && <div className="p-6"><EmptyState icon={Radar} title="Nenhuma conta encontrada" text="Ajuste a busca ou os filtros." /></div>}
          </>
        )}
      </section>

      {alvo && <CompartilharPixel alvo={alvo} onClose={() => setAlvo(null)} pixels={todos} contas={contas} bms={bms} />}
    </div>
  );
}

const ITENS: [Tipo, string][] = [["contas", "Com contas de anúncio"], ["bm", "Com outra BM"], ["catalogos", "Com catálogos"]];

function MenuCompartilhar({ onPick }: { onPick: (t: Tipo) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); btn.current?.focus(); } };
    const click = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-px-menu]") && !btn.current?.contains(e.target as Node)) close(); };
    document.addEventListener("keydown", key); document.addEventListener("mousedown", click); window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); window.removeEventListener("scroll", close, true); };
  }, [pos]);
  return (
    <>
      <Button
        ref={btn} variant="outline" size="sm" aria-haspopup="menu" aria-expanded={!!pos}
        onClick={() => { if (pos) return setPos(null); const r = btn.current!.getBoundingClientRect(); setPos({ top: r.bottom + 4, right: window.innerWidth - r.right }); }}
      ><Share2 /> Compartilhar <ChevronDown /></Button>
      {pos && createPortal(
        <div data-px-menu role="menu" style={{ top: pos.top, right: pos.right }} className="animate-in fade-in-0 slide-in-from-top-1 fixed z-50 w-56 rounded-xl border border-white/10 bg-card p-1 shadow-2xl duration-150">
          {ITENS.map(([t, label]) => (
            <button key={t} role="menuitem" type="button" className="block w-full rounded-lg px-2.5 py-2 text-left text-sm hover:bg-secondary" onClick={() => { setPos(null); onPick(t); }}>{label}</button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
