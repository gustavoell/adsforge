"use client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// botão de envio que pede confirmação (pt-BR) antes de disparar o formulário; `icon` = versão só-ícone (linha da lista)
export function ConfirmButton({ mensagem, children, formAction, form, icon, title, className }: { mensagem: string; className?: string; children: React.ReactNode; formAction?: (fd: FormData) => void | Promise<void>; form?: string; icon?: boolean; title?: string }) {
  return (
    <Button
      type="submit" form={form} formAction={formAction} title={title} aria-label={title}
      variant={icon ? "ghost" : "destructive"} size={icon ? "icon-sm" : "sm"} className={icon ? cn("size-8 text-destructive hover:text-destructive", className) : className}
      onClick={(e) => { if (!window.confirm(mensagem)) e.preventDefault(); }}
    >
      {children}
    </Button>
  );
}
