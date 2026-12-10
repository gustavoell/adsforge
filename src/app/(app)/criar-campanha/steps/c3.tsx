"use client";
import { cn } from "@/lib/utils";

// peças visuais do passo Conjuntos (caixas internas, rótulos, selos)
export const Box = ({ className, children }: { className?: string; children: React.ReactNode }) => <div className={cn("rounded-[10px] border border-border bg-muted/50 p-3", className)}>{children}</div>;
export const Lbl = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-xs font-medium">{children}</span>;

export const Selo = ({ tone = "green", children }: { tone?: "green" | "amber"; children: React.ReactNode }) => (
  <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium", tone === "green" ? "border-success/40 bg-success/10 text-success" : "border-warning/40 bg-warning/15 text-warning")}>{children}</span>
);
