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
