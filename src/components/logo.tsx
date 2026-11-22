import { Hammer } from "lucide-react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="bg-brand flex size-8 items-center justify-center rounded-lg text-white shadow-lg shadow-violet-500/25">
        <Hammer className="size-4" />
      </span>
      {!compact && <span className="text-lg">AdsForge</span>}
    </span>
  );
}
