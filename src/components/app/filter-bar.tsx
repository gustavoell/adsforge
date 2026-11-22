"use client";
import { Search } from "lucide-react";
import type { ReactNode } from "react";

export const selectClass = "h-[38px] rounded-[9px] border border-border bg-secondary px-3 text-[13px] outline-none transition-colors hover:border-white/15 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

export function FilterBar({ value, onChange, placeholder = "Buscar...", children }: { value: string; onChange: (v: string) => void; placeholder?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-60 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-[15px] -translate-y-1/2 text-subtle-foreground" />
        <input
          type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
          className="h-[38px] w-full rounded-[9px] border border-border bg-secondary pl-8 pr-3 text-[13px] outline-none transition-colors placeholder:text-subtle-foreground hover:border-white/15 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
        />
      </label>
      {children}
    </div>
  );
}
