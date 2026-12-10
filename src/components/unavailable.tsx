import { cn } from "@/lib/utils";

// Reference features AdsForge only shows visually (they serve to get around Meta or don't apply
// to an internal tool): the control appears disabled, with this text in the tooltip, and nothing is saved.
export const UNAVAILABLE = "Indisponível no AdsForge";

// badge in the style of the reference badges (9px, bold, uppercase)
export function UnavailableBadge({ className }: { className?: string }) {
  return (
    <span title={UNAVAILABLE} className={cn("inline-flex items-center rounded border border-muted-foreground/15 bg-muted px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-muted-foreground/70 uppercase", className)}>
      Indisponível
    </span>
  );
}
