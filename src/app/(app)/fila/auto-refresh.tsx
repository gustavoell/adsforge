"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { notifyEnabled } from "@/lib/notify";

// refreshes every 3 s while `active` (there is a job publishing/queued/running).
// With the notice enabled in Settings, keeps refreshing in the background and notifies when the queue empties.
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  const was = useRef(active);
  useEffect(() => {
    if (was.current && !active && notifyEnabled()) new Notification("AdsForge", { body: "Os lotes da fila terminaram de processar." });
    was.current = active;
    if (!active) return;
    const t = setInterval(() => { if (!document.hidden || notifyEnabled()) router.refresh(); }, 3000);
    // with the tab hidden it does not refresh; on return, refreshes right away (otherwise the card stays frozen until the next cycle)
    const back = () => { if (!document.hidden) router.refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [active, router]);
  return null;
}
