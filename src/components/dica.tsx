"use client";
import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";
import { cn } from "@/lib/utils";

// dica branca da referência: 12px, 6×12, raio 8, seta de 10px, entra com fade + zoom + deslize de 8px em 150 ms; sem `text` fica desligada
export function Dica({ text, side = "top", sideOffset = 4, className, children }: { text?: ReactNode; side?: "top" | "bottom"; sideOffset?: number; className?: string; children: ReactElement }) {
  return (
    <Tooltip.Root disabled={!text}>
      <Tooltip.Trigger delay={0} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={sideOffset} className="z-[80]">
          <Tooltip.Popup className={cn("max-w-[320px] origin-[var(--transform-origin)] rounded-[8px] bg-foreground px-3 py-1.5 text-xs leading-relaxed text-balance text-background transition-[opacity,scale,translate] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[side=bottom]:data-[starting-style]:-translate-y-2 data-[side=top]:data-[starting-style]:translate-y-2", className)}>
            {text}
            <Tooltip.Arrow className="size-2.5 rotate-45 rounded-[2px] bg-foreground data-[side=bottom]:-top-[5px] data-[side=top]:-bottom-[5px]" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
