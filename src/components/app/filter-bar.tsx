"use client";
import { Search } from "lucide-react";
import type { ReactNode } from "react";

export const selectClass = "h-9 rounded-lg border border-white/8 bg-background px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function FilterBar({ value, onChange, placeholder = "Buscar...", children }: { value: string; onChange: (v: string) => void; placeholder?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-60 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
          className="h-9 w-full rounded-lg border border-white/8 bg-background pl-9 pr-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </label>
      {children}
    </div>
  );
}
