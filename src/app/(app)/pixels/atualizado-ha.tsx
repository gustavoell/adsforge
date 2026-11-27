"use client";
import { useEffect, useState } from "react";

function ha(iso: string, now: number) {
  const m = Math.floor((now - Date.parse(iso)) / 60_000);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `há ${h} ${h === 1 ? "hora" : "horas"}` : `há ${Math.floor(h / 24)} dias`;
}

// "Atualizado há …" a partir do instante em que o servidor leu os dados; reavalia a cada 30 s
export function AtualizadoHa({ iso }: { iso: string }) {
  const [now, setNow] = useState(() => Date.parse(iso));
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return <span className="text-[12px] text-muted-foreground">Atualizado {ha(iso, now)}</span>;
}
