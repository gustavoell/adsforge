"use client";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, Search } from "lucide-react";
import { IconChevronDown, IconStack2 } from "@/components/icons/tabler";
import { useRef, useState } from "react";
import { Facebook } from "@/components/app/facebook-icon";
import { MAX_INSTAGRAM_PER_ACCOUNT } from "@/lib/bulk/schema";
import { filterActivePoolPages } from "@/lib/page-pools";
import { cn } from "@/lib/utils";
import type { PageOpt, PagePoolOpt } from "../types";
import { popupBox } from "./account-picker";

// brand icons (tabler, stroke 2) that lucide doesn't have, like the reference
const tabler = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export { Facebook };
const Instagram = ({ className }: { className?: string }) => <svg {...tabler} className={className}><path d="M4 8a4 4 0 0 1 4 -4h8a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h-8a4 4 0 0 1 -4 -4z" /><path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" /><path d="M16.5 7.5v.01" /></svg>;

// full-width trigger: 36px, white/6 background, field border, 14/500, 14px arrow at 50% (the cyan border with the list open is the Page's only)
const triggerClass = "flex h-9 w-full cursor-pointer items-center gap-2 rounded-[8px] border border-input bg-input/30 px-3 py-2 text-left text-[14px] font-medium outline-none transition-colors hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

// 32px search: in Page with the magnifier inside (padding 4 12 4 32) and only the cyan border on focus; in Instagram (`noSearchIcon`) it's the
// reference's default field: px-3, shadow and 3px ring on focus
function SearchBox({ ref, value, onChange, placeholder, noSearchIcon }: { ref?: React.Ref<HTMLInputElement>; value: string; onChange: (v: string) => void; placeholder: string; noSearchIcon?: boolean }) {
  return (
    <div className="relative">
      {!noSearchIcon && <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 opacity-50" />}
      <input ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder.replace(/\.\.\.$/, "")}
        className={cn("h-8 w-full rounded-[8px] border border-input bg-input/30 py-1 text-[14px] outline-none placeholder:text-muted-foreground", noSearchIcon ? "px-3 shadow-xs transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" : "pl-8 pr-3 transition-colors focus:border-[rgb(0,166,226)]")} />
    </div>
  );
}

// the account's page: 400px box, 4px below and left-aligned; 56px row with checkbox, Facebook icon and name
export function PagePicker({
  pages,
  value,
  onPick,
  required = 1,
  invalid,
  blacklistedName,
}: {
  pages: PageOpt[];
  value: string;
  onPick: (p: PageOpt) => void;
  required?: number;
  invalid?: boolean;
  blacklistedName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const f = q.trim().toLowerCase();
  const vis = pages.filter((p) => !f || p.name.toLowerCase().includes(f) || p.fbPageId.includes(f));
  const sel = pages.find((p) => p.fbPageId === value);
  const onOpenChange = (o: boolean) => { setOpen(o); if (!o) setQ(""); };
  const label = sel?.name ?? (blacklistedName ? `Blacklist: ${blacklistedName}` : value || "Selecione…");
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger aria-label="Página" aria-invalid={invalid || undefined} className={cn(triggerClass, "data-[popup-open]:border-ring", invalid && "border-destructive")}>
        {sel && <Facebook className="size-4 shrink-0 text-[oklch(0.546_0.245_262.881)]" />}
        <span className={cn("min-w-0 flex-1 truncate", !sel && (blacklistedName ? "text-warning" : "text-muted-foreground"))}>{label}</span>
        <ChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={searchRef} className={cn(popupBox, "w-[400px] max-w-[var(--available-width)]")}>
            <div className="space-y-2 border-b border-border p-2">
              <p className="text-xs text-muted-foreground">Necessário: <b className="font-medium text-foreground">{required} {required === 1 ? "anúncio" : "anúncios"}</b> · {pages.length} páginas disponíveis</p>
              <SearchBox ref={searchRef} value={q} onChange={setQ} placeholder="Buscar por nome ou ID..." />
            </div>
            <ul role="listbox" aria-label="Páginas" className="h-[250px] space-y-1 overflow-y-auto p-1">
              {vis.map((p) => {
                const on = p.fbPageId === value;
                return (
                  <li key={p.id} role="option" aria-selected={on}>
                    <button type="button" onClick={() => { onPick(p); onOpenChange(false); }} className={cn("flex min-h-14 w-full items-center gap-3 rounded-[8px] border p-2 text-left transition-colors", on ? "border-primary/30 bg-primary/10" : "border-transparent hover:bg-accent")}>
                      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] border", on ? "border-primary bg-primary text-white" : "border-input bg-input/30")}>{on && <Check className="size-3" strokeWidth={3} />}</span>
                      <Facebook className="size-4 shrink-0 text-[oklch(0.546_0.245_262.881)]" />
                      <span className="min-w-0 flex-1 truncate text-[14px]">{p.name}</span>
                    </button>
                  </li>
                );
              })}
              {!vis.length && <li className="p-4 text-center text-sm text-muted-foreground">Nenhuma página encontrada para esta busca</li>}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// Page Pool picker per ad account
export function PoolPicker({
  pools,
  connectionId,
  value,
  onPick,
  invalid,
}: {
  pools: PagePoolOpt[];
  connectionId?: string | null;
  value: string;
  onPick: (poolId: string) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const f = q.trim().toLowerCase();
  const vis = pools.filter((pl) => !f || pl.name.toLowerCase().includes(f) || (pl.description ?? "").toLowerCase().includes(f));
  const sel = pools.find((pl) => pl.id === value);
  const onOpenChange = (o: boolean) => { setOpen(o); if (!o) setQ(""); };

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger aria-label="Pool de Páginas" aria-invalid={invalid || undefined} className={cn(triggerClass, "data-[popup-open]:border-ring", invalid && "border-destructive")}>
        {sel && <IconStack2 className="size-4 shrink-0 text-primary" />}
        <span className={cn("min-w-0 flex-1 truncate", !sel && "text-muted-foreground")}>
          {sel ? sel.name : value ? "Pool indisponível" : "Selecione um pool…"}
        </span>
        <ChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={searchRef} className={cn(popupBox, "w-[400px] max-w-[var(--available-width)]")}>
            <div className="space-y-2 border-b border-border p-2">
              <p className="text-xs text-muted-foreground">{pools.length} {pools.length === 1 ? "pool disponível" : "pools disponíveis"} (somente páginas ativas)</p>
              <SearchBox ref={searchRef} value={q} onChange={setQ} placeholder="Buscar pool por nome..." />
            </div>
            <ul role="listbox" aria-label="Pools de Páginas" className="max-h-[250px] space-y-1 overflow-y-auto p-1">
              {vis.map((pl) => {
                const on = pl.id === value;
                const activePages = filterActivePoolPages(pl.items, { connectionId, requireCanAdvertise: true });
                const blacklistedCount = pl.items.filter((it) => it.blacklisted).length;
                return (
                  <li key={pl.id} role="option" aria-selected={on}>
                    <button
                      type="button"
                      onClick={() => { onPick(pl.id); onOpenChange(false); }}
                      className={cn(
                        "flex min-h-14 w-full items-center gap-3 rounded-[8px] border p-2 text-left transition-colors",
                        on ? "border-primary/30 bg-primary/10" : "border-transparent hover:bg-accent",
                      )}
                    >
                      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] border", on ? "border-primary bg-primary text-white" : "border-input bg-input/30")}>
                        {on && <Check className="size-3" strokeWidth={3} />}
                      </span>
                      <IconStack2 className="size-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium">{pl.name}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {activePages.length} {activePages.length === 1 ? "página ativa" : "páginas ativas"} nesta conexão
                          {blacklistedCount > 0 ? ` · ${blacklistedCount} na blacklist ignoradas` : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {!vis.length && <li className="p-4 text-center text-sm text-muted-foreground">Nenhum pool encontrado</li>}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// Instagram profiles (several, in rotation per ad; empty = the page's Instagram): 320px box with search and a list of up to 240px
export function InstagramPicker({ pages, value, onChange }: { pages: PageOpt[]; value: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const profiles = [...new Map(pages.filter((p) => p.igId).map((p) => [p.igId!, p.igUser])).entries()]; // one per profile
  const f = q.trim().toLowerCase().replace(/^@/, "");
  const vis = profiles.filter(([id, user]) => !f || id.includes(f) || (user ?? "").toLowerCase().includes(f));
  const nameOf = (id: string) => `@${profiles.find(([x]) => x === id)?.[1] ?? id}`;
  const full = value.length >= MAX_INSTAGRAM_PER_ACCOUNT;
  const onOpenChange = (o: boolean) => { setOpen(o); if (!o) setQ(""); };
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      {/* like the reference: the border doesn't change when open or focused, the hover background switches instantly and the text and arrow (at 50%) turn white */}
      <Popover.Trigger aria-label="Perfis do Instagram" className={cn(triggerClass, "shadow-xs text-muted-foreground transition-[color,box-shadow] hover:text-foreground focus-visible:border-input")}>
        <Instagram className="size-3.5 shrink-0 text-pink-600" />
        <span className="min-w-0 flex-1 truncate">{value.length ? value.map(nameOf).join(", ") : "Automático (Instagram da página)"}</span>
        {value.length > 1 && <span className="shrink-0 text-[11px]">{value.length} em rodízio</span>}
        <IconChevronDown className="size-3.5 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={searchRef} className={cn(popupBox, "w-[320px] max-w-[var(--available-width)]")}>
            <div className="space-y-2 border-b border-border p-2">
              <SearchBox noSearchIcon ref={searchRef} value={q} onChange={setQ} placeholder="Buscar por @username ou ID..." />
              <p className="text-xs text-muted-foreground">{value.length}/{MAX_INSTAGRAM_PER_ACCOUNT} selecionados · nenhum = automático</p>
            </div>
            {!vis.length ? <p className="p-3 text-xs text-muted-foreground">Nenhum perfil do Instagram vinculado a esta conta de anúncio na BM</p> : (
              <ul role="listbox" aria-label="Perfis do Instagram" aria-multiselectable className="max-h-60 space-y-1 overflow-y-auto p-1">
                {vis.map(([id, user]) => {
                  const on = value.includes(id);
                  return (
                    <li key={id} role="option" aria-selected={on}>
                      {/* the list stays open to check several; the checking order is the rotation order */}
                      <button type="button" disabled={!on && full} title={!on && full ? `Máximo de ${MAX_INSTAGRAM_PER_ACCOUNT} perfis por conta` : undefined} onClick={() => onChange(on ? value.filter((x) => x !== id) : [...value, id])} className={cn("flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50", on ? "bg-primary/10" : "hover:bg-accent")}>
                        <Instagram className="size-4 shrink-0 text-pink-500" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px]">@{user ?? id}</span>
                          <span className="block truncate font-mono text-[10px] text-muted-foreground">ID: {id}</span>
                        </span>
                        {on && <Check className="size-4 shrink-0 text-primary" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
