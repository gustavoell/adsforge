// local (per-device) preference to notify when the queue's jobs finish
export const NOTIFY_KEY = "notificar-fila";

export function notifyEnabled(): boolean {
  try { return typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem(NOTIFY_KEY) === "1"; } catch { return false; }
}
