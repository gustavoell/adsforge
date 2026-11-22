"use client";
import { Button } from "@/components/ui/button";

export function RemoverButton({ id, nome, action }: { id: string; nome: string; action: (fd: FormData) => Promise<void> }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Remover a conexão "${nome}"? As contas e o histórico continuam salvos, mas deixam de ser sincronizados.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="destructive">Remover</Button>
    </form>
  );
}
