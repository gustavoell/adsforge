// Meta simulada para testar a fila no dev sem conta real (`META_SIMULADO=1 npm run worker`).
// Só responde por conexões com o token de teste; qualquer outro token vai para a Meta de verdade.
// shortcut: cobre só as chamadas do worker (criar campanha/conjunto/anúncio, imagem, vídeo, criativo e a busca por nome).
import type { GraphOpts } from "@/lib/meta/client";

type Graph = <T>(token: string, path: string, opts?: GraphOpts) => Promise<T>;

export const TOKEN_TESTE = "TOKEN_FAKE_DE_TESTE";
const LATENCIA_MS = 500; // parecido com uma chamada real, para a barra de progresso andar

export function comMetaSimulada(real: Graph, latencia = LATENCIA_MS): Graph {
  let n = 0;
  const simulada = async (path: string, opts?: GraphOpts): Promise<unknown> => {
    await new Promise((r) => setTimeout(r, latencia));
    const id = `sim${Date.now()}${n++}`;
    if (opts?.method === "POST") return path.endsWith("/adimages") ? { images: { arquivo: { hash: `hash_${id}` } } } : { id };
    if (/\/(campaigns|adsets|ads)$/.test(path)) return { data: [] }; // busca por nome: nada criado antes
    return { status: { video_status: "ready" }, picture: "https://example.invalid/miniatura.jpg" }; // status do vídeo
  };
  return <T,>(token: string, path: string, opts?: GraphOpts) => (token === TOKEN_TESTE ? (simulada(path, opts) as Promise<T>) : real<T>(token, path, opts));
}
