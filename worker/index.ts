// Worker da fila: `npm run worker`. Roda fora do Next; lê .env.local se existir.
try { process.loadEnvFile(".env.local"); } catch { /* variáveis já no ambiente */ }

const PER_ACCOUNT = 2;
const TOTAL = 6;
const IDLE_MS = 1000;
// ritmo por conta: a Meta tem limite por segundo para criar/editar campanha, conjunto e anúncio
// e pede tráfego distribuído; 1 item por segundo por conta evita rajadas
const MIN_GAP_MS = 1000;

async function main() {
  // import dinâmico: o env precisa estar carregado antes de `@/lib/env` validar
  const { graph } = await import("@/lib/meta/client");
  const { supabaseWorkerDb } = await import("./db");
  const { processItem } = await import("./process-item");
  const { comMetaSimulada } = await import("./meta-simulada");
  const { contasEmEspera } = await import("./ritmo");
  const db = supabaseWorkerDb();
  // META_SIMULADO=1: a conta de teste (token falso) recebe respostas simuladas; as reais seguem para a Meta
  const simulado = process.env.META_SIMULADO === "1";
  const deps = { graph: simulado ? comMetaSimulada(graph) : graph, db, now: () => new Date() };
  const inflight = new Map<Promise<void>, string>(); // promessa → conta
  const lastStart = new Map<string, number>(); // conta → início do último item
  let stopping = false;
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.on(sig, () => {
      if (!stopping) console.log(`[worker] ${sig}: terminando ${inflight.size} item(ns) em andamento`);
      stopping = true;
    });
  }
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  console.log(simulado ? "[worker] iniciado (Meta simulada para a conta de teste)" : "[worker] iniciado");

  while (!stopping) {
    let item = null;
    if (inflight.size < TOTAL) {
      const count = new Map<string, number>();
      for (const acc of inflight.values()) count.set(acc, (count.get(acc) ?? 0) + 1);
      const now = Date.now();
      const cooling = contasEmEspera(lastStart, now, MIN_GAP_MS);
      const full = [...new Set([...[...count].filter(([, n]) => n >= PER_ACCOUNT).map(([a]) => a), ...cooling])];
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
    lastStart.set(it.ad_account_id, Date.now());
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
