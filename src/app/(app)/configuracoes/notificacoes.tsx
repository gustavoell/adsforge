"use client";
import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SettingsCard } from "./settings-card";

import { NOTIFY_KEY } from "@/lib/notify";
type Estado = "indisponivel" | "default" | "granted" | "denied";

export function Notificacoes() {
  const [estado, setEstado] = useState<Estado>("default");
  const [ligado, setLigado] = useState(false);
  useEffect(() => {
    // só existe no navegador
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEstado(typeof Notification === "undefined" ? "indisponivel" : Notification.permission);
    try { setLigado(localStorage.getItem(NOTIFY_KEY) === "1"); } catch { /* bloqueado */ }
  }, []);

  async function alternar() {
    if (ligado) {
      setLigado(false);
      try { localStorage.removeItem(NOTIFY_KEY); } catch { /* bloqueado */ }
      return;
    }
    const p = estado === "granted" ? "granted" : await Notification.requestPermission();
    setEstado(p);
    if (p !== "granted") return;
    setLigado(true);
    try { localStorage.setItem(NOTIFY_KEY, "1"); } catch { /* bloqueado */ }
  }

  return (
    <SettingsCard icon={Bell} title="Notificações do navegador" text="Avisa neste dispositivo quando os lotes da Fila de Processamento terminam, mesmo com a aba em segundo plano (com a Fila aberta).">
      {estado === "indisponivel" && <p className="rounded-lg border border-border bg-background p-3 text-[13px] text-muted-foreground">Este navegador não suporta notificações.</p>}
      {estado === "denied" && <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400">As notificações estão bloqueadas no navegador. Para reativar, libere nas configurações do site.</p>}
      {(estado === "default" || estado === "granted") && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4">
          <div>
            <p className="text-[14px] font-semibold">Avisar quando a fila terminar</p>
            <p className="text-[13px] text-muted-foreground">{ligado ? "Ligado neste dispositivo." : "Desligado."}</p>
          </div>
          <div className="flex items-center gap-2">
            {ligado && <Button variant="outline" onClick={() => new Notification("AdsForge", { body: "Notificações funcionando." })}>Testar</Button>}
            <button type="button" role="switch" aria-checked={ligado} aria-label="Avisar quando a fila terminar" onClick={() => void alternar()}
              className={cn("relative h-6 w-11 rounded-full transition-colors", ligado ? "bg-primary" : "bg-muted")}>
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] duration-150", ligado ? "left-[22px]" : "left-0.5")} />
            </button>
          </div>
        </div>
      )}
    </SettingsCard>
  );
}
