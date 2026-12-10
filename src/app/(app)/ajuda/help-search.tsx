"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ComponentProps, type FormEvent } from "react";
import { Select } from "@/components/app/select";
import { IconMessageCircle, IconSearch } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";

// as in the reference: typing does not change the screen; Enter with text opens the results page (pushed to history), empty does nothing
function useSearch(initial = "") {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const search = (e: FormEvent) => {
    e.preventDefault();
    const t = q.trim();
    if (t) router.push(`/ajuda/busca?q=${encodeURIComponent(t)}`);
  };
  return { q, setQ, search };
}

const HOME_PLACEHOLDER = "Buscar artigos por erro, recurso ou passo a passo";

export function HomeSearch() {
  const { q, setQ, search } = useSearch();
  return (
    <form role="search" onSubmit={search} className="relative mt-5 max-w-[680px]">
      <IconSearch className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-info" />
      <input
        value={q} onChange={(e) => setQ(e.target.value)} aria-label={HOME_PLACEHOLDER} placeholder={HOME_PLACEHOLDER}
        className="h-[50px] w-full rounded-[10px] border border-info/45 bg-[rgba(163,204,238,0.06)] py-1 pr-3 pl-11 text-[15px] text-white shadow-[0_0_0_4px_rgba(0,166,226,0.08),0_0_30px_rgba(0,166,226,0.12)] outline-none transition-[color,box-shadow] placeholder:text-[#8b94a7] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </form>
  );
}

const COMPACT_PLACEHOLDER = "Buscar artigos na Central de Ajuda";

// search box at the top of the topic and results pages
export function CompactSearch({ initialQuery: initial = "" }: { initialQuery?: string }) {
  const { q, setQ, search } = useSearch(initial);
  return (
    <form role="search" onSubmit={search} className="relative max-w-[680px]">
      <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-info" />
      <input
        value={q} onChange={(e) => setQ(e.target.value)} aria-label={COMPACT_PLACEHOLDER} placeholder={COMPACT_PLACEHOLDER}
        className="h-[42px] w-full min-w-0 rounded-lg border border-input bg-transparent py-1 pr-3 pl-10 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
      />
    </form>
  );
}

const termFromUrl = (sp: URLSearchParams) => (sp.get("q") ?? "").trim();

// on the results page the search box and the title get the URL term already in the shell (before the list), and follow Back navigation
export function SearchFromUrl() {
  const q = termFromUrl(useSearchParams());
  return <CompactSearch key={q} initialQuery={q} />;
}

export function SearchTitle() {
  const q = termFromUrl(useSearchParams());
  return <h2 className="font-[family-name:var(--font-help-center-title)] text-[26px] leading-tight font-extrabold tracking-[-0.03em] break-words">Resultados para &quot;{q}&quot;</h2>;
}

// opens the same support panel as the floating button (help-bubble); forwards props so it can sit inside a <Tip>
export function SupportButton({ className, onClick, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button" {...props} onClick={(e) => { onClick?.(e); window.dispatchEvent(new Event("ajuda:abrir")); }}
      className={cn("bg-brand inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-3 text-sm font-medium whitespace-nowrap text-white outline-none transition-[color,box-shadow] hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50", className)}
    >
      <IconMessageCircle className="size-4" />Falar com o suporte
    </button>
  );
}

type TopicItem = { href: string; label: string; n: number };

// side list of topics from 1024px up; below that it becomes a dropdown
export function SideNav({ items: items, active: active = "" }: { items: TopicItem[]; active?: string }) {
  const router = useRouter();
  return (
    <div className="min-w-0 lg:self-start">
      <Select value={active} onChange={(e) => router.push(e.target.value)} aria-label="Escolher tema" className="h-[42px] w-full rounded-lg border border-input bg-transparent px-3 text-sm dark:bg-input/30 lg:hidden">
        {!active && <option value="" className="text-muted-foreground">Escolher tema</option>}
        {items.map((o) => <option key={o.href} value={o.href}>{o.label}</option>)}
      </Select>
      <nav aria-label="Temas" className="hidden rounded-[14px] border bg-card p-2 text-card-foreground lg:block">
        <ul className="flex flex-col gap-0.5">
          {items.map((it) => (
            <li key={it.href}>
              <Link
                href={it.href} aria-current={it.href === active ? "page" : undefined}
                className={cn("flex items-center justify-between gap-3 rounded-lg px-[11px] py-2 text-[13px] transition-colors", it.href === active ? "bg-info/10 font-semibold text-foreground shadow-[inset_2px_0_0_#00a6e2]" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}
              >
                <span className="min-w-0 break-words">{it.label}</span>
                <span className="font-mono text-[11px] font-medium text-[#646b7d] tabular-nums dark:text-[#8b94a7]">{it.n}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export function SideNavFromUrl({ items: items }: { items: TopicItem[] }) {
  const p = usePathname();
  return <SideNav items={items} active={items.some((i) => i.href === p) ? p : ""} />;
}
