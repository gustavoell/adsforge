"use client";
import { useEffect, useState } from "react";
import { timeAgo } from "../catalogo/logic";

// "Atualizado há …" in the reference format, from the moment the server read the data; re-evaluates every 30 s
export function UpdatedAgo({ iso }: { iso: string }) {
  const [now, setNow] = useState(() => Date.parse(iso));
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return <span className="text-xs leading-4 text-muted-foreground">Atualizado {timeAgo(now - Date.parse(iso))}</span>;
}
