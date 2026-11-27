"use client";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RemoverButton({ id, nome, action }: { id: string; nome: string; action: (fd: FormData) => Promise<void> }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Remover o perfil "${nome}"? As contas e o histórico continuam salvos, mas deixam de ser sincronizados.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline" size="icon-sm" aria-label={`Remover ${nome}`} title="Remover" className="h-8 w-9 border-destructive/40 text-destructive hover:bg-destructive/15"><Trash2 /></Button>
    </form>
  );
}
