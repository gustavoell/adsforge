// Fuso Horário das Configurações: rótulos "(UTC-03:00) Sao Paulo" e a lista da referência (Populares + Todos os fusos)
export const FUSO_PADRAO = "America/Sao_Paulo";

export const POPULARES = [
  "America/Argentina/Buenos_Aires", "America/Santiago", "America/Sao_Paulo", "America/Bogota", "America/New_York",
  "America/Chicago", "America/Mexico_City", "America/Denver", "America/Los_Angeles", "Europe/Lisbon",
  "Europe/London", "Europe/Berlin", "Europe/Madrid", "Europe/Paris", "Asia/Dubai",
  "Asia/Kolkata", "Asia/Shanghai", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland",
];

export function fusoValido(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

// "GMT-03:00" -> "-03:00"; o GMT puro (alguns motores) e o "GMT+00:00" viram "+00:00"
function offset(tz: string, agora: Date): string {
  const v = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(agora).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return v.replace("GMT", "") || "+00:00";
}

export const rotuloFuso = (tz: string, agora = new Date()) => `(UTC${offset(tz, agora)}) ${tz.split("/").pop()!.replace(/_/g, " ")}`;

export type Fuso = { tz: string; rotulo: string };

export function listaFusos(agora = new Date()): { populares: Fuso[]; todos: Fuso[] } {
  const f = (tz: string) => ({ tz, rotulo: rotuloFuso(tz, agora) });
  return {
    populares: POPULARES.map(f),
    // como na referência, "Todos os fusos" não repete os Populares (o Intl chama Kolkata de Calcutta, então ela fica)
    todos: Intl.supportedValuesOf("timeZone").filter((tz) => !POPULARES.includes(tz)).map(f).sort((a, b) => a.rotulo.localeCompare(b.rotulo)),
  };
}
