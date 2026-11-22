import { Hammer } from "lucide-react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Hammer className="size-4" />
      </span>
      {!compact && <span className="text-lg">AdsForge</span>}
    </span>
  );
}
