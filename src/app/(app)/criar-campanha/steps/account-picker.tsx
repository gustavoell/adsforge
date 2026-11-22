"use client";
import { Check, ChevronsUpDown, CreditCard, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { utcOffsetLabel } from "@/lib/tz";
import { cn } from "@/lib/utils";
import type { AccountOpt } from "../types";

const MAX = 100;
const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  ativa: { text: "Ativa", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" },
  pendente: { text: "Pendente", cls: "border-amber-500/30 bg-amber-500/10 text-amber-400" },
  desativada: { text: "Desativada", cls: "border-red-500/30 bg-red-500/10 text-red-400" },
  encerrada: { text: "Encerrada", cls: "border-red-500/30 bg-red-500/10 text-red-400" },
  sumiu: { text: "Não encontrada", cls: "border-white/15 bg-white/5 text-muted-foreground" },
};
const pill = "rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-none";

export function AccountPicker({ accounts, selected, onChange }: { accounts: AccountOpt[]; selected: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [onlyActive, setOnlyActive] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const chosen = useMemo(() => new Set(selected), [selected]);

  // fecha ao clicar fora ou com Esc
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    requestAnimationFrame(() => search.current?.focus());
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const term = q.trim().toLowerCase();
  const list = accounts.filter((a) =>
    (!onlyActive || a.status === "ativa") &&
    (!term || a.name.toLowerCase().includes(term) || a.fbId.replace(/^act_/, "").includes(term)),
  );
  const selectable = list.filter((a) => !a.block);
  const toggle = (id: string) => onChange(chosen.has(id) ? selected.filter((x) => x !== id) : selected.length >= MAX ? selected : [...selected, id]);
  const selectAll = () => onChange([...selected, ...selectable.filter((a) => !chosen.has(a.id)).map((a) => a.id)].slice(0, MAX));
  const picked = accounts.filter((a) => chosen.has(a.id));

  return (
    <div ref={box} className="relative">
      <button
        type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex min-h-[38px] w-full items-center gap-2 rounded-[9px] border border-border bg-secondary px-3 py-1.5 text-left text-[14px] transition-colors hover:border-white/15"
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {picked.length === 0 && <span className="text-subtle-foreground">Selecionar contas de anúncio…</span>}
          {picked.slice(0, 6).map((a) => (
            <span key={a.id} className="inline-flex items-center gap-1.5 rounded-md bg-background/60 px-2 py-0.5">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              <span className="max-w-48 truncate">{a.name}</span>
            </span>
          ))}
          {picked.length > 6 && <span className="text-[12px] text-muted-foreground">+{picked.length - 6}</span>}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-subtle-foreground" />
      </button>

      {open && (
        <div className="animate-in fade-in-0 zoom-in-95 absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-white/10 bg-popover shadow-2xl duration-150">
          <div className="relative border-b border-border">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
            <input
              ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar conta de anúncio…" aria-label="Buscar conta de anúncio"
              className="h-10 w-full bg-transparent pl-9 pr-3 text-[14px] outline-none placeholder:text-subtle-foreground"
            />
          </div>
          <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2 text-[12px]">
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input type="checkbox" className="accent-[var(--primary)]" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />
              Apenas ativas
            </label>
            <div className="flex items-center gap-3 text-subtle-foreground">
              <span className="tabular-nums">{list.length} de {accounts.length}</span>
              <button type="button" onClick={selectAll} disabled={!selectable.length || selected.length >= MAX} className="font-medium hover:text-foreground disabled:opacity-40">Selecionar todas</button>
            </div>
          </div>
          <ul role="listbox" aria-multiselectable="true" aria-label="Contas de anúncio" className="max-h-72 overflow-y-auto py-1">
            {list.map((a) => {
              const on = chosen.has(a.id);
              const disabled = !!a.block || (!on && selected.length >= MAX);
              const st = a.status ? STATUS_LABEL[a.status] : undefined;
              const utc = utcOffsetLabel(a.timezone);
              return (
                <li key={a.id} role="option" aria-selected={on} aria-disabled={disabled}>
                  <button
                    type="button" disabled={disabled} onClick={() => toggle(a.id)} title={a.block ?? undefined}
                    className={cn("flex w-full items-center gap-3 px-3 py-2 text-left transition-colors", disabled ? "cursor-not-allowed opacity-45" : "hover:bg-secondary/70", on && "bg-primary/8")}
                  >
                    <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[5px] border", on ? "border-primary bg-primary text-white" : "border-white/25")}>
                      {on && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">{a.name}</span>
                      <span className="block truncate font-mono text-[10px] text-subtle-foreground">ID {a.fbId.replace(/^act_/, "")}{a.block ? ` · ${a.block}` : ""}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {a.noPayment && (
                        <span className={cn(pill, "inline-flex items-center gap-1 border-white/15 bg-white/5 font-medium text-muted-foreground")}>
                          <CreditCard className="size-3" /> Pagamento não verificado
                        </span>
                      )}
                      {st && <span className={cn(pill, st.cls)}>{st.text}</span>}
                      {a.currency && <span className={cn(pill, "border-white/15 bg-white/5 text-foreground")}>{a.currency}</span>}
                      {utc && <span className={cn(pill, "border-white/15 bg-white/5 text-foreground")}>{utc}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
            {list.length === 0 && <li className="px-3 py-6 text-center text-[14px] text-subtle-foreground">Nenhuma conta encontrada.</li>}
          </ul>
          <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[12px] text-subtle-foreground">
            <span className="tabular-nums">{selected.length}/{MAX} selecionadas</span>
            <button type="button" onClick={() => onChange([])} disabled={!selected.length} className="inline-flex items-center gap-1 font-medium hover:text-foreground disabled:opacity-40">
              <X className="size-3.5" /> Limpar seleção
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
