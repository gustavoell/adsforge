"use client";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { Fragment, useMemo, useRef, useState } from "react";
import { utcOffsetLabel } from "@/lib/tz";
import { cn } from "@/lib/utils";
import type { AccountOpt } from "../types";
import { Tip } from "@/components/tip";
import { IconCreditCardOff } from "@/components/icons/tabler";

const MAX = 100;
// the reference's badge: 16px pill, 10/500
export const pill = "inline-flex h-4 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 text-[10px] font-medium leading-none";
// same names as ACCOUNT_STATUS (lib/accounts), in the picker's bordered badge
const YELLOW = "border-warning/20 bg-warning/10 text-warning", RED = "border-destructive/20 bg-destructive/10 text-destructive";
const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  ativa: { text: "Ativa", cls: "border-success/20 bg-success/10 text-success" },
  pendente: { text: "Pendente", cls: YELLOW },
  "em análise de risco": { text: "Em análise de risco", cls: YELLOW },
  "aguardando liquidação": { text: "Aguardando liquidação", cls: YELLOW },
  "em carência": { text: "Em carência", cls: YELLOW },
  "pendente fechamento": { text: "Pendente fechamento", cls: YELLOW },
  desativada: { text: "Bloqueada", cls: RED },
  encerrada: { text: "Fechada", cls: RED },
  sumiu: { text: "Não atualizada", cls: "border-border bg-muted text-muted-foreground" },
};
// trigger and floating box of the step's lists (accounts, existing campaign, category, country), like the reference's popovers;
// the hover background switches instantly and focus only gets the ring (the border stays the field's)
export const trigger = "flex min-h-[42px] w-full cursor-pointer items-center gap-2 rounded-[8px] border border-input bg-input/30 px-3 py-2 text-left text-sm shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50";
export const popupBox = "origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0";

// 16px checkbox (radius 6): in the rows the border is blue (dimmed if unchecked); `soft` = filters and categories
export function CheckBox({ on, soft, className }: { on: boolean; soft?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-[6px] border transition-colors", soft && "shadow-xs", on ? "border-primary bg-primary text-white" : soft ? "border-input bg-input/30" : "border-primary opacity-50", className)}>
      {on && <Check className={soft ? "size-3.5" : "size-3"} strokeWidth={soft ? 2 : 3} />}
    </span>
  );
}

// search row at the top of the lists: 36px, magnifier at 50%
export function SearchInput({ ref, value, onChange, placeholder }: { ref?: React.Ref<HTMLInputElement>; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="flex h-9 items-center gap-2 border-b border-border px-3">
      <Search className="size-4 shrink-0 opacity-50" />
      <input ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder.replace(/(\.\.\.|…)$/, "")} className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground" />
    </div>
  );
}

// `placeholder` and `hideSelectAll`: the reference's Campaigns picker says "Selecionar contas" and has no "Selecionar todas"
export function AccountPicker({ id, accounts, selected, onChange, placeholder = "Selecione uma ou mais contas", hideSelectAll }: { id?: string; accounts: AccountOpt[]; selected: string[]; onChange: (ids: string[]) => void; placeholder?: string; hideSelectAll?: boolean }) {
  const [q, setQ] = useState("");
  const [onlyActive, setOnlyActive] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const chosen = useMemo(() => new Set(selected), [selected]);

  const term = q.trim().toLowerCase();
  // the counter ignores the search; while searching, the chosen ones stay on top
  const pool = accounts.filter((a) => !onlyActive || a.status === "ativa" || chosen.has(a.id));
  const list = term ? [...pool.filter((a) => chosen.has(a.id)), ...pool.filter((a) => !chosen.has(a.id) && (a.name.toLowerCase().includes(term) || a.fbId.replace(/^act_/, "").includes(term)))] : pool;
  const selectable = list.filter((a) => !a.block);
  const toggle = (id: string) => onChange(chosen.has(id) ? selected.filter((x) => x !== id) : selected.length >= MAX ? selected : [...selected, id]);
  const selectAll = () => onChange([...selected, ...selectable.filter((a) => !chosen.has(a.id)).map((a) => a.id)].slice(0, MAX));
  const picked = accounts.filter((a) => chosen.has(a.id));

  return (
    <Popover.Root onOpenChange={(o) => { if (!o) setConfirmClear(false); }}>
      <Popover.Trigger id={id} role="combobox" aria-label="Contas de anúncio" className={trigger}>
        {/* like the reference, each account (and the comma) is an item with 6px between them: "● A , ● B" */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {picked.length === 0 && <span className="text-muted-foreground">{placeholder}</span>}
          {/* from 4 accounts on the trigger shows only the badge with the count, like the reference */}
          {picked.length > 3 && <><span className="inline-flex items-center rounded-full bg-destructive px-2 py-0.5 text-xs font-medium text-white">{picked.length} contas</span> selecionadas</>}
          {picked.length <= 3 && picked.map((a, i) => (
            <Fragment key={a.id}>
              {i > 0 && <span className="text-muted-foreground">, </span>}
              <span className="inline-flex min-w-0 items-center gap-1">
                <span className="size-1.5 shrink-0 rounded-full bg-success" />
                <span className="break-words">{a.name}</span>
              </span>
            </Fragment>
          ))}
        </span>
        {/* inherits the text color: with an account chosen it's white at 50% */}
        <ChevronsUpDown className={cn("size-4 shrink-0 opacity-50", !picked.length && "text-muted-foreground")} />
      </Popover.Trigger>

      <Popover.Portal>
        {/* 580px, left-aligned and 4px below; doesn't follow the trigger's width */}
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={search} className={cn(popupBox, "w-[580px] max-w-[var(--available-width)]")}>
            <SearchInput ref={search} value={q} onChange={setQ} placeholder="Buscar conta de anúncio..." />
            <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2">
              <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium leading-4 text-muted-foreground">
                <input type="checkbox" className="peer sr-only" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />
                <CheckBox soft on={onlyActive} className="peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40" />
                Apenas ativas
              </label>
              <div className="flex items-center gap-3 text-[10px]">
                <span className="tabular-nums text-muted-foreground">{pool.length} de {accounts.length}</span>
                {/* like the reference, only the limit dims the button (a search without results doesn't) */}
                {!hideSelectAll && <button type="button" onClick={selectAll} disabled={selected.length >= MAX} className="cursor-pointer text-muted-foreground/50 transition-colors hover:text-muted-foreground disabled:pointer-events-none disabled:opacity-30">Selecionar todas</button>}
              </div>
            </div>
            {/* each account takes 44px (38px row + gap, including after the last one), like the reference's virtualized list */}
            <ul role="listbox" aria-multiselectable="true" aria-label="Contas de anúncio" className="max-h-80 overflow-y-auto">
              {list.map((a) => {
                const on = chosen.has(a.id);
                const disabled = !!a.block || (!on && selected.length >= MAX);
                const st = a.status ? STATUS_LABEL[a.status] : undefined;
                const utc = utcOffsetLabel(a.timezone);
                return (
                  <li key={a.id} role="option" aria-selected={on} aria-disabled={disabled} className="h-11">
                    <button
                      type="button" disabled={disabled} onClick={() => toggle(a.id)} title={a.block ?? undefined}
                      className="flex min-h-[38px] w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-0.5 text-left text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
                    >
                      <CheckBox on={on} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{a.name}</span>
                        <span className="block truncate font-mono text-[10px] text-muted-foreground">ID {a.fbId.replace(/^act_/, "")}{a.block ? ` · ${a.block}` : ""}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {a.noPayment && (
                          <span className={cn(pill, "rounded-[5px] border-border bg-muted text-muted-foreground")}>
                            {/* crossed-out card */}
                            <IconCreditCardOff className="size-3" /> Pagamento não verificado
                          </span>
                        )}
                        {st && (a.status === "ativa"
                          ? <Tip text="Conta ativa e pronta para criar anúncios"><span className={cn(pill, st.cls, "cursor-help")}>{st.text}</span></Tip>
                          : <span className={cn(pill, st.cls)}>{st.text}</span>)}
                        {a.currency && <span className={cn(pill, "border-border bg-background text-foreground")}>{a.currency}</span>}
                        {utc && <span className={cn(pill, "border-border bg-background text-foreground")}>{utc}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
              {list.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nenhuma conta encontrada.</li>}
            </ul>
            {/* clearing asks for confirmation on the same row; without a chosen account the footer disappears */}
            {selected.length > 0 && <div className="flex items-center justify-end gap-2 border-t border-border px-3 py-2">
              {confirmClear ? (
                <>
                  <span className="text-xs text-muted-foreground">Limpar todas?</span>
                  <button type="button" onClick={() => setConfirmClear(false)} className="h-6 cursor-pointer rounded-[8px] px-2 text-[11px] font-medium text-foreground transition-[color,box-shadow] hover:bg-accent/50">Cancelar</button>
                  {/* like the reference, Confirmar doesn't change background on hover */}
                  <button type="button" onClick={() => { onChange([]); setConfirmClear(false); }} className="h-6 cursor-pointer rounded-[8px] bg-destructive/60 px-2 text-[11px] font-medium text-white transition-[color,box-shadow]">Confirmar</button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmClear(true)} className="h-6 cursor-pointer rounded-[8px] px-2 text-[11px] font-medium text-muted-foreground transition-[color,box-shadow] hover:bg-accent/50 hover:text-destructive">Limpar seleção</button>
              )}
            </div>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
