// Worker da fila: `npm run worker`. Roda fora do Next; lê .env.local se existir.
try { process.loadEnvFile(".env.local"); } catch { /* variáveis já no ambiente */ }

const PER_ACCOUNT = 2;
const TOTAL = 6;
const IDLE_MS = 1000;

async function main() {
  // import dinâmico: o env precisa estar carregado antes de `@/lib/env` validar
  const { graph } = await import("@/lib/meta/client");
  const { supabaseWorkerDb } = await import("./db");
  const { processItem } = await import("./process-item");
  const db = supabaseWorkerDb();
  const deps = { graph, db, now: () => new Date() };
  const inflight = new Map<Promise<void>, string>(); // promessa → conta
  let stopping = false;
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.on(sig, () => {
      if (!stopping) console.log(`[worker] ${sig}: terminando ${inflight.size} item(ns) em andamento`);
      stopping = true;
    });
  }
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  console.log("[worker] iniciado");

  while (!stopping) {
    let item = null;
    if (inflight.size < TOTAL) {
      const count = new Map<string, number>();
      for (const acc of inflight.values()) count.set(acc, (count.get(acc) ?? 0) + 1);
      const full = [...count].filter(([, n]) => n >= PER_ACCOUNT).map(([a]) => a);
      try {
        item = await db.claimNext(full);
      } catch (e) {
        console.error("[worker] erro ao buscar item:", (e as Error).message);
      }
    }
    if (!item) {
      await Promise.race([sleep(IDLE_MS), ...inflight.keys()]);
      continue;
    }
    const it = item;
    const p: Promise<void> = processItem(it, deps)
      .then((r) => console.log(`[worker] ${it.level} ${it.id}: ${r}`))
      .catch((e) => console.error(`[worker] ${it.level} ${it.id}: erro inesperado:`, (e as Error).message))
      .finally(() => inflight.delete(p));
    inflight.set(p, it.ad_account_id);
  }
  await Promise.all(inflight.keys());
  console.log("[worker] parado");
}

main().catch((e) => {
  console.error("[worker] falha fatal:", (e as Error).message);
  process.exit(1);
});
