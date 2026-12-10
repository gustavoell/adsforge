// Settings time zone: "(UTC-03:00) Sao Paulo" labels and the reference's list (Populares + Todos os fusos)
export const DEFAULT_TIMEZONE = "America/Sao_Paulo";

export const POPULAR_TIMEZONES = [
  "America/Argentina/Buenos_Aires", "America/Santiago", "America/Sao_Paulo", "America/Bogota", "America/New_York",
  "America/Chicago", "America/Mexico_City", "America/Denver", "America/Los_Angeles", "Europe/Lisbon",
  "Europe/London", "Europe/Berlin", "Europe/Madrid", "Europe/Paris", "Asia/Dubai",
  "Asia/Kolkata", "Asia/Shanghai", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland",
];

export function isValidTimezone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

// "GMT-03:00" -> "-03:00"; bare GMT (some engines) and "GMT+00:00" become "+00:00"
function offset(tz: string, now: Date): string {
  const v = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return v.replace("GMT", "") || "+00:00";
}

export const timezoneLabel = (tz: string, now = new Date()) => `(UTC${offset(tz, now)}) ${tz.split("/").pop()!.replace(/_/g, " ")}`;

export type TimezoneOption = { tz: string; label: string };

export function listTimezones(now = new Date()): { popular: TimezoneOption[]; all: TimezoneOption[] } {
  const f = (tz: string) => ({ tz, label: timezoneLabel(tz, now) });
  return {
    popular: POPULAR_TIMEZONES.map(f),
    // as in the reference, "Todos os fusos" does not repeat the Populares (Intl calls Kolkata Calcutta, so that one stays)
    all: Intl.supportedValuesOf("timeZone").filter((tz) => !POPULAR_TIMEZONES.includes(tz)).map(f).sort((a, b) => a.label.localeCompare(b.label)),
  };
}
