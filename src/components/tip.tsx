"use client";
import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";
import { cn } from "@/lib/utils";

// reference white tooltip: 12/16, 6×12, radius 8, 10px from the target, 10px arrow, enters with fade + zoom + 8px slide in 150 ms; without `text` it's disabled.
// `open`/`onOpenChange`: controlled from outside (e.g. opened together with a dialog); `delay`: some reference tooltips wait 200-300 ms to open
export function Tip({ text, side = "top", sideOffset = 10, className, open, onOpenChange, delay = 0, children }: { text?: ReactNode; delay?: number; side?: "top" | "bottom" | "left" | "right"; sideOffset?: number; className?: string; open?: boolean; onOpenChange?: (open: boolean) => void; children: ReactElement }) {
  return (
    <Tooltip.Root disabled={!text} open={open} onOpenChange={onOpenChange}>
      <Tooltip.Trigger delay={delay} render={children} />
      <Tooltip.Portal>
        {/* collisionPadding 0 like the reference Radix: touches the usable edge of the screen */}
        <Tooltip.Positioner side={side} sideOffset={sideOffset} collisionPadding={0} className="z-[80]">
          <Tooltip.Popup className={cn("max-w-[320px] origin-[var(--transform-origin)] rounded-[8px] bg-foreground px-3 py-1.5 text-xs text-balance text-background transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[side=bottom]:data-[starting-style]:-translate-y-2 data-[side=top]:data-[starting-style]:translate-y-2 data-[side=right]:data-[starting-style]:-translate-x-2 data-[side=left]:data-[starting-style]:translate-x-2", className)}>
            {text}
            {/* arrow center 2px into the bubble (the tip sticks out ~5px), like the reference translate-y-[calc(-50%_-_2px)] */}
            <Tooltip.Arrow className="size-2.5 rotate-45 rounded-[2px] bg-foreground data-[side=bottom]:-top-[3px] data-[side=top]:-bottom-[3px] data-[side=right]:-left-[3px] data-[side=left]:-right-[3px]" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
