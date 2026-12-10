// Simulated Meta to test the queue in dev without a real account (`META_SIMULADO=1 npm run worker`).
// Only answers for connections with the test token; any other token goes to the real Meta.
// shortcut: covers only the worker's calls (create campaign/ad set/ad, image, video, creative and the lookup by name).
import type { GraphOpts } from "@/lib/meta/client";

type Graph = <T>(token: string, path: string, opts?: GraphOpts) => Promise<T>;

export const TEST_TOKEN = "TOKEN_FAKE_DE_TESTE";
const LATENCY_MS = 500; // similar to a real call, so the progress bar moves

export function withSimulatedMeta(real: Graph, latency = LATENCY_MS): Graph {
  let n = 0;
  const simulated = async (path: string, opts?: GraphOpts): Promise<unknown> => {
    await new Promise((r) => setTimeout(r, latency));
    const id = `sim${Date.now()}${n++}`;
    if (opts?.method === "POST") return path.endsWith("/adimages") ? { images: { arquivo: { hash: `hash_${id}` } } } : { id };
    if (/\/(campaigns|adsets|ads)$/.test(path)) return { data: [] }; // lookup by name: nothing created before
    return { status: { video_status: "ready" }, picture: "https://example.invalid/miniatura.jpg" }; // video status
  };
  return <T,>(token: string, path: string, opts?: GraphOpts) => (token === TEST_TOKEN ? (simulated(path, opts) as Promise<T>) : real<T>(token, path, opts));
}
