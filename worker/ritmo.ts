// Contas ainda no intervalo mínimo desde o último item; remove do mapa as que já saíram dele (o mapa não cresce sem limite).
export function contasEmEspera(lastStart: Map<string, number>, now: number, gapMs: number): string[] {
  const esperando: string[] = [];
  for (const [conta, t] of lastStart) {
    if (now - t < gapMs) esperando.push(conta);
    else lastStart.delete(conta);
  }
  return esperando;
}
