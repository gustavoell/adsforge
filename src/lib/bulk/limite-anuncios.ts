import { mensagemMeta } from "@/lib/meta/erros";
import { agregarVolume, type AdsVolumeRow } from "@/lib/meta/ads-volume";
import type { PlannedItem } from "./expand";

export type AvaliacaoLimite = { status: "ok" | "aviso" | "bloqueio"; total: number; limite: number | null };

// limite ausente ou 0 = desconhecido: não bloqueia; aviso a partir de 80% (em inteiros, sem erro de ponto flutuante)
export function avaliarLimite({ atual, pendentes, novos, limite }: { atual: number; pendentes: number; novos: number; limite: number | null }): AvaliacaoLimite {
  const total = atual + pendentes + novos;
  if (!limite || limite <= 0) return { status: "ok", total, limite: null };
  if (total > limite) return { status: "bloqueio", total, limite };
  return { status: total * 5 >= limite * 4 ? "aviso" : "ok", total, limite };
}

export function novosPorPagina(items: PlannedItem[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const it of items) {
    const p = it.level === "ad" ? it.payload.pageId : null;
    if (typeof p === "string" && p) out.set(p, (out.get(p) ?? 0) + 1);
  }
  return out;
}

export type DepsLimite = {
  contas: { id: string; nome: string }[];
  novos: Map<string, number>;
  nomesPaginas: Record<string, string>;
  // string = motivo em pt-BR de não ter conseguido ler (sem token, proxy bloqueado...)
  lerVolume: (contaId: string) => Promise<AdsVolumeRow[] | string>;
  contarPendentes: (pageIds: string[]) => Promise<Map<string, number>>;
  // anúncios criados pausados não contam no limite da Meta (só ACTIVE ou em análise): aí nunca bloqueia, só avisa
  ativar: boolean;
  prazoMs?: number;
};

// o cliente Graph espera minutos em limite de chamadas; uma checagem que só avisa não pode segurar a publicação tanto tempo
const PRAZO_MS = 20_000;

function comPrazo<T>(p: Promise<T>, ms: number): Promise<T | string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tempo = new Promise<string>((ok) => { timer = setTimeout(() => ok("tempo esgotado"), ms); });
  p.catch(() => {}); // a leitura abandonada pode falhar depois: sem rejeição não tratada
  return Promise.race([p, tempo]).finally(() => clearTimeout(timer));
}

// O limite da Meta é por página (actor_id de /act_{id}/ads_volume), somando todas as contas: os novos de todas as contas do
// lote contam juntos. Falha ao ler a Meta ou a fila nunca bloqueia a publicação, só avisa.
export async function verificarLimiteAnuncios(d: DepsLimite): Promise<{ bloqueios: string[]; avisos: string[] }> {
  const bloqueios: string[] = [], avisos: string[] = [];
  const paginas = [...d.novos.keys()];
  if (!paginas.length) return { bloqueios, avisos };

  const respostas: AdsVolumeRow[][] = [];
  const fim = Date.now() + (d.prazoMs ?? PRAZO_MS);
  // uma conta por vez, como em sincronizarSlots: o ritmo e o recuo do cliente Graph valem por chamada
  for (const c of d.contas) {
    let r: AdsVolumeRow[] | string;
    try {
      const resta = fim - Date.now();
      r = resta > 0 ? await comPrazo(d.lerVolume(c.id), resta) : "tempo esgotado";
    } catch (e) {
      r = mensagemMeta(e, "Falha ao consultar o Facebook.");
    }
    if (typeof r === "string") avisos.push(`Conta ${c.nome}: não foi possível verificar o limite de anúncios (${r})`);
    else respostas.push(r);
  }
  if (!respostas.length) return { bloqueios, avisos };

  let pendentes = new Map<string, number>();
  try {
    pendentes = await d.contarPendentes(paginas);
  } catch {
    avisos.push("Não foi possível contar os anúncios já na fila; o limite foi verificado só com os da Meta e os novos.");
  }

  const volume = agregarVolume(respostas);
  for (const p of paginas) {
    const v = volume.get(p);
    const atual = v?.running ?? 0, fila = pendentes.get(p) ?? 0, novos = d.novos.get(p) ?? 0;
    const a = avaliarLimite({ atual, pendentes: fila, novos, limite: v?.limit ?? null });
    if (a.status === "ok") continue;
    const uso = `Página ${d.nomesPaginas[p] ?? p}: ${atual} em veiculação/análise + ${fila} na fila + ${novos} novos`;
    if (!d.ativar) avisos.push(`${uso} = ${a.total} de ${a.limite}. Os anúncios serão criados pausados e só contam no limite ao ativar.`);
    else if (a.status === "bloqueio") bloqueios.push(`${uso} excede o limite de ${a.limite}.`);
    else avisos.push(`${uso} = ${a.total} de ${a.limite} (${Math.floor((a.total * 100) / a.limite!)}% do limite).`);
  }
  return { bloqueios, avisos };
}
