"use client";
import { useEffect, useState } from "react";
import { ha } from "../catalogo/logica";

// "Atualizado há …" no formato da referência, a partir do instante em que o servidor leu os dados; reavalia a cada 30 s
export function AtualizadoHa({ iso }: { iso: string }) {
  const [now, setNow] = useState(() => Date.parse(iso));
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return <span className="text-xs leading-4 text-muted-foreground">Atualizado {ha(now - Date.parse(iso))}</span>;
}
