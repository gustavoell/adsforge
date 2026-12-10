import { metaErrorMessage } from "@/lib/meta/errors";
import { aggregateVolume, type AdsVolumeRow } from "@/lib/meta/ads-volume";
import type { PlannedItem } from "./expand";

export type LimitCheck = { status: "ok" | "aviso" | "bloqueio"; total: number; limit: number | null };

// missing or 0 limit = unknown: doesn't block; warning from 80% (in integers, no floating-point error)
export function evaluateLimit({ current, pending, added, limit }: { current: number; pending: number; added: number; limit: number | null }): LimitCheck {
  const total = current + pending + added;
  if (!limit || limit <= 0) return { status: "ok", total, limit: null };
  if (total > limit) return { status: "bloqueio", total, limit: limit };
  return { status: total * 5 >= limit * 4 ? "aviso" : "ok", total, limit: limit };
}

export function newAdsPerPage(items: PlannedItem[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const it of items) {
    const p = it.level === "ad" ? it.payload.pageId : null;
    if (typeof p === "string" && p) out.set(p, (out.get(p) ?? 0) + 1);
  }
  return out;
}

export type AdLimitDeps = {
  accounts: { id: string; name: string }[];
  newAds: Map<string, number>;
  pageNames: Record<string, string>;
  // string = pt-BR reason it couldn't read (no token, proxy blocked...)
  readVolume: (accountId: string) => Promise<AdsVolumeRow[] | string>;
  countPending: (pageIds: string[]) => Promise<Map<string, number>>;
  // ads created paused don't count toward Meta's limit (only ACTIVE or in review): then it never blocks, only warns
  activate: boolean;
  timeoutMs?: number;
};

// the Graph client waits minutes on rate limits; a check that only warns can't hold up publishing that long
const TIMEOUT_MS = 20_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<string>((ok) => { timer = setTimeout(() => ok("tempo esgotado"), ms); });
  p.catch(() => {}); // the abandoned read may fail later: no unhandled rejection
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

// Meta's limit is per page (actor_id from /act_{id}/ads_volume), summing all accounts: the new ones from every account in the
// job count together. Failing to read Meta or the queue never blocks publishing, it only warns.
export async function checkAdLimits(d: AdLimitDeps): Promise<{ blocks: string[]; warnings: string[] }> {
  const blocks: string[] = [], warnings: string[] = [];
  const pages = [...d.newAds.keys()];
  if (!pages.length) return { blocks, warnings };

  const responses: AdsVolumeRow[][] = [];
  const deadline = Date.now() + (d.timeoutMs ?? TIMEOUT_MS);
  // one account at a time, as in sincronizarSlots: the Graph client's pace and backoff apply per call
  for (const c of d.accounts) {
    let r: AdsVolumeRow[] | string;
    try {
      const remaining = deadline - Date.now();
      r = remaining > 0 ? await withTimeout(d.readVolume(c.id), remaining) : "tempo esgotado";
    } catch (e) {
      r = metaErrorMessage(e, "Falha ao consultar o Facebook.");
    }
    if (typeof r === "string") warnings.push(`Conta ${c.name}: não foi possível verificar o limite de anúncios (${r})`);
    else responses.push(r);
  }
  if (!responses.length) return { blocks, warnings };

  let pendingByPage = new Map<string, number>();
  try {
    pendingByPage = await d.countPending(pages);
  } catch {
    warnings.push("Não foi possível contar os anúncios já na fila; o limite foi verificado só com os da Meta e os novos.");
  }

  const volume = aggregateVolume(responses);
  for (const p of pages) {
    const v = volume.get(p);
    const current = v?.running ?? 0, queued = pendingByPage.get(p) ?? 0, added = d.newAds.get(p) ?? 0;
    const a = evaluateLimit({ current, pending: queued, added, limit: v?.limit ?? null });
    if (a.status === "ok") continue;
    const usage = `Página ${d.pageNames[p] ?? p}: ${current} em veiculação/análise + ${queued} na fila + ${added} novos`;
    if (!d.activate) warnings.push(`${usage} = ${a.total} de ${a.limit}. Os anúncios serão criados pausados e só contam no limite ao ativar.`);
    else if (a.status === "bloqueio") blocks.push(`${usage} excede o limite de ${a.limit}.`);
    else warnings.push(`${usage} = ${a.total} de ${a.limit} (${Math.floor((a.total * 100) / a.limit!)}% do limite).`);
  }
  return { blocks, warnings };
}
