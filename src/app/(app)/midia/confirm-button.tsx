"use client";
import { Button } from "@/components/ui/button";

// botão de envio que pede confirmação (pt-BR) antes de disparar o formulário
export function ConfirmButton({ mensagem, children, formAction }: { mensagem: string; children: React.ReactNode; formAction?: (fd: FormData) => void | Promise<void> }) {
  return (
    <Button type="submit" variant="destructive" size="sm" formAction={formAction} onClick={(e) => { if (!window.confirm(mensagem)) e.preventDefault(); }}>
      {children}
    </Button>
  );
}
