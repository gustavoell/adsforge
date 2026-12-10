import { Hammer } from "lucide-react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 font-semibold tracking-tight">
      <span className="bg-brand flex size-8 shrink-0 items-center justify-center rounded-[9px] text-white shadow-[0_4px_12px_-4px] shadow-violet-500/50">
        <Hammer className="size-[18px]" />
      </span>
      {!compact && <span className="text-[17px] leading-none">AdsForge</span>}
    </span>
  );
}
