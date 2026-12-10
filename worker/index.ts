// Queue worker: `npm run worker`. Runs outside Next; reads .env.local if present.
try { process.loadEnvFile(".env.local"); } catch { /* variables already in the environment */ }

const PER_ACCOUNT = 2;
const TOTAL = 6;
const IDLE_MS = 1000;
// per-account pace: Meta has a per-second limit for creating/editing campaigns, ad sets and ads
// and asks for spread-out traffic; 1 item per second per account avoids bursts
const MIN_GAP_MS = 1000;

async function main() {
  // dynamic import: the env must be loaded before `@/lib/env` validates it
  const { graph } = await import("@/lib/meta/client");
  const { supabaseWorkerDb } = await import("./db");
  const { processItem } = await import("./process-item");
  const { withSimulatedMeta } = await import("./simulated-meta");
  const { accountsInCooldown } = await import("./pace");
  const db = supabaseWorkerDb();
  // META_SIMULADO=1: the test account (fake token) gets simulated responses; real ones go on to Meta
  const simulated = process.env.META_SIMULADO === "1";
  const deps = { graph: simulated ? withSimulatedMeta(graph) : graph, db, now: () => new Date() };
  const inflight = new Map<Promise<void>, string>(); // promise → account
  const lastStart = new Map<string, number>(); // account → start of its last item
  let stopping = false;
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.on(sig, () => {
      if (!stopping) console.log(`[worker] ${sig}: finishing ${inflight.size} in-flight item(s)`);
      stopping = true;
    });
  }
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  console.log(simulated ? "[worker] started (simulated Meta for the test account)" : "[worker] started");

  while (!stopping) {
    let item = null;
    if (inflight.size < TOTAL) {
      const count = new Map<string, number>();
      for (const acc of inflight.values()) count.set(acc, (count.get(acc) ?? 0) + 1);
      const now = Date.now();
      const cooling = accountsInCooldown(lastStart, now, MIN_GAP_MS);
      const full = [...new Set([...[...count].filter(([, n]) => n >= PER_ACCOUNT).map(([a]) => a), ...cooling])];
      try {
        item = await db.claimNext(full);
      } catch (e) {
        console.error("[worker] error fetching item:", (e as Error).message);
      }
    }
    if (!item) {
      await Promise.race([sleep(IDLE_MS), ...inflight.keys()]);
      continue;
    }
    const it = item;
    lastStart.set(it.ad_account_id, Date.now());
    const p: Promise<void> = processItem(it, deps)
      .then((r) => console.log(`[worker] ${it.level} ${it.id}: ${r}`))
      .catch((e) => console.error(`[worker] ${it.level} ${it.id}: unexpected error:`, (e as Error).message))
      .finally(() => inflight.delete(p));
    inflight.set(p, it.ad_account_id);
  }
  await Promise.all(inflight.keys());
  console.log("[worker] stopped");
}

main().catch((e) => {
  console.error("[worker] fatal error:", (e as Error).message);
  process.exit(1);
});
