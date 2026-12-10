"use client";
import { Search } from "lucide-react";
import type { ReactNode } from "react";

export const selectClass = "h-9 rounded-[8px] border border-input bg-secondary px-3 text-[14px] max-md:h-11 max-md:text-base outline-none transition-colors not-data-[popup-open]:hover:border-primary/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

export function FilterBar({ value, onChange, placeholder = "Buscar...", children }: { value: string; onChange: (v: string) => void; placeholder?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-0 flex-1 basis-60">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
        <input
          type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
          className="h-9 w-full rounded-[8px] border border-input bg-secondary pl-9 pr-3 text-[14px] max-md:h-11 max-md:text-base outline-none transition-colors placeholder:text-subtle-foreground hover:border-foreground/15 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
        />
      </label>
      {children}
    </div>
  );
}
