"use client";
import { useEffect, useState } from "react";
import { IconBell, IconBellOff } from "@/components/icons/tabler-settings";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SettingsCard } from "./settings-card";

import { NOTIFY_KEY } from "@/lib/notify";
type PermissionState = "indisponivel" | "default" | "granted" | "denied";

export function NotificationSettings() {
  const [permission, setPermission] = useState<PermissionState>("default");
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    // only exists in the browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPermission(typeof Notification === "undefined" ? "indisponivel" : Notification.permission);
    try { setEnabled(localStorage.getItem(NOTIFY_KEY) === "1"); } catch { /* blocked */ }
  }, []);

  async function toggle() {
    if (enabled) {
      setEnabled(false);
      try { localStorage.removeItem(NOTIFY_KEY); } catch { /* blocked */ }
      return;
    }
    const p = permission === "granted" ? "granted" : await Notification.requestPermission();
    setPermission(p);
    if (p !== "granted") return;
    setEnabled(true);
    try { localStorage.setItem(NOTIFY_KEY, "1"); } catch { /* blocked */ }
  }

  return (
    // the reference says "Notificações push" and sends real push; here the notice only fires with the Queue open, hence the title
    <SettingsCard icon={IconBell} title="Notificações do navegador" text="Receba alertas em tempo real sobre a fila diretamente neste dispositivo (com a Fila aberta).">
      {permission === "indisponivel" && <p className="rounded-lg border border-border bg-background p-3 text-[13px] text-muted-foreground">Este navegador não suporta notificações.</p>}
      {permission === "denied" && (
        <div role="alert" className="relative grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border bg-card px-4 py-3 text-sm text-destructive">
          <IconBellOff className="size-4 translate-y-0.5" />
          <div className="col-start-2 grid justify-items-start gap-1 text-sm text-destructive/90">Você bloqueou as notificações no navegador. Para reativar, acesse as configurações do site nas configurações do navegador.</div>
        </div>
      )}
      {(permission === "default" || permission === "granted") && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4">
          <div>
            <p className="text-[14px] font-semibold">Avisar quando a fila terminar</p>
            <p className="text-[13px] text-muted-foreground">{enabled ? "Ligado neste dispositivo." : "Desligado."}</p>
          </div>
          <div className="flex items-center gap-2">
            {enabled && <Button variant="outline" onClick={() => new Notification("AdsForge", { body: "Notificações funcionando." })}>Testar</Button>}
            <button type="button" role="switch" aria-checked={enabled} aria-label="Avisar quando a fila terminar" onClick={() => void toggle()}
              className={cn("relative h-6 w-11 rounded-full transition-colors", enabled ? "bg-primary" : "bg-muted")}>
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] duration-150", enabled ? "left-[22px]" : "left-0.5")} />
            </button>
          </div>
        </div>
      )}
    </SettingsCard>
  );
}
