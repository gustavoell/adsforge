"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

// atualiza a cada 3 s só enquanto `active` (há lote publicando/na fila/rodando)
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => { if (!document.hidden) router.refresh(); }, 3000);
    return () => clearInterval(t);
  }, [active, router]);
  return null;
}
