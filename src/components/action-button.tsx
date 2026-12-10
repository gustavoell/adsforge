"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

type Run = () => Promise<{ ok: true } | { ok: false; error: string }>;

// Button that runs a server action, asks for confirmation first if requested (pt-BR) and shows the error beside it.
export function ActionButton({ run, confirmText, variant = "outline", size = "sm", title, className, children }: {
  run: Run; confirmText?: string; variant?: "outline" | "destructive" | "default" | "ghost"; size?: "sm" | "xs" | "icon-sm" | "default"; title?: string; className?: string; children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        type="button" variant={variant} size={size} title={title} className={className} disabled={pending}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return;
          setError(null);
          start(async () => {
            const r = await run();
            if (!r.ok) setError(r.error);
            router.refresh();
          });
        }}
      >
        {pending ? "..." : children}
      </Button>
      {error && <span className="max-w-xs text-xs text-destructive">{error}</span>}
    </span>
  );
}
