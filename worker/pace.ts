// Accounts still within the minimum gap since their last item; removes from the map the ones already past it (so the map doesn't grow unbounded).
export function accountsInCooldown(lastStart: Map<string, number>, now: number, gapMs: number): string[] {
  const waiting: string[] = [];
  for (const [account, t] of lastStart) {
    if (now - t < gapMs) waiting.push(account);
    else lastStart.delete(account);
  }
  return waiting;
}
