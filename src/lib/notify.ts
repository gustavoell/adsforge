// preferência local (por dispositivo) de avisar quando os lotes da fila terminam
export const NOTIFY_KEY = "notificar-fila";

export function notifyEnabled(): boolean {
  try { return typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem(NOTIFY_KEY) === "1"; } catch { return false; }
}
