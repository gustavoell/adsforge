"use client";
import { cn } from "@/lib/utils";

// peças visuais do passo Conjuntos (caixas internas, rótulos, selos)
export const Box = ({ className, children }: { className?: string; children: React.ReactNode }) => <div className={cn("rounded-[10px] border border-border bg-muted/50 p-3", className)}>{children}</div>;
export const Lbl = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-xs font-medium">{children}</span>;

export const Selo = ({ tone = "green", children }: { tone?: "green" | "amber"; children: React.ReactNode }) => (
  <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium", tone === "green" ? "border-green-400/40 bg-green-400/10 text-green-400" : "border-amber-500/40 bg-amber-500/15 text-amber-400")}>{children}</span>
);
