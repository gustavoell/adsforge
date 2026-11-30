"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { notifyEnabled } from "@/lib/notify";

// atualiza a cada 3 s enquanto `active` (há lote publicando/na fila/rodando).
// Com o aviso ligado em Configurações, segue atualizando em segundo plano e avisa quando a fila esvazia.
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  const was = useRef(active);
  useEffect(() => {
    if (was.current && !active && notifyEnabled()) new Notification("AdsForge", { body: "Os lotes da fila terminaram de processar." });
    was.current = active;
    if (!active) return;
    const t = setInterval(() => { if (!document.hidden || notifyEnabled()) router.refresh(); }, 3000);
    // com a aba escondida não atualiza; ao voltar, atualiza na hora (senão o cartão fica parado até o próximo ciclo)
    const voltar = () => { if (!document.hidden) router.refresh(); };
    document.addEventListener("visibilitychange", voltar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", voltar); };
  }, [active, router]);
  return null;
}
