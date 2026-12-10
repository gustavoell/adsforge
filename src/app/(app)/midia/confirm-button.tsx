"use client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// submit button that asks for confirmation (pt-BR) before submitting the form; `icon` = icon-only version (list row)
export function ConfirmButton({ message: message, children, formAction, form, icon, title, className }: { message: string; className?: string; children: React.ReactNode; formAction?: (fd: FormData) => void | Promise<void>; form?: string; icon?: boolean; title?: string }) {
  return (
    <Button
      type="submit" form={form} formAction={formAction} title={title} aria-label={title}
      variant={icon ? "ghost" : "destructive"} size={icon ? "icon-sm" : "sm"} className={icon ? cn("size-8 text-destructive hover:text-destructive", className) : className}
      onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}
    >
      {children}
    </Button>
  );
}
