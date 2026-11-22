// "America/New_York" → "UTC-5" (deslocamento atual, considera horário de verão)
export function utcOffsetLabel(timeZone: string | null | undefined, at: Date = new Date()): string {
  if (!timeZone) return "";
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "";
    if (part === "GMT" || part === "GMT+0") return "UTC";
    return part.replace(/^GMT/, "UTC");
  } catch {
    return "";
  }
}

// minutos de deslocamento do fuso no instante `ms` (positivo = à frente de UTC)
function offsetMin(timeZone: string, ms: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(ms).map((x) => [x.type, x.value]),
  );
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000);
}

// "2026-01-15T10:00" (hora de parede) + fuso IANA → "2026-01-15T10:00:00-03:00".
// shortcut: horário inexistente (salto do horário de verão) cai na hora seguinte, sem aviso; fuso inválido lança RangeError.
export function wallToIso(wall: string, timeZone: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(wall);
  if (!m) throw new RangeError(`Data/hora inválida: ${wall}`);
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const off = offsetMin(timeZone, asUtc - offsetMin(timeZone, asUtc) * 60000);
  const a = Math.abs(off);
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00${off < 0 ? "-" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}
