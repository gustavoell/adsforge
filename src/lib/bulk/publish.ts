import type { ItemRow } from "./plan";

export type PublishStore = {
  lock(jobId: string): Promise<boolean>; // draft -> publishing; false = another call already took it
  insert(rows: ItemRow[]): Promise<string | null>; // error message or null
  deleteItems(ids: string[]): Promise<boolean>; // false = couldn't delete
  finish(jobId: string, total: number): Promise<boolean>; // publishing -> queued
  revert(jobId: string): Promise<void>; // publishing -> draft
};

export type PublishResult = { ok: true } | { ok: false; error: string; detail?: unknown };

// Takes the job before saving; on failure deletes only this call's ids and returns the job to draft.
export async function runPublish(store: PublishStore, jobId: string, rows: Record<"campaign" | "adset" | "ad", ItemRow[]>, total: number): Promise<PublishResult> {
  if (!(await store.lock(jobId))) return { ok: false, error: "Este lote já está sendo publicado." };
  const mine = [...rows.campaign, ...rows.adset, ...rows.ad].map((r) => r.id);
  const undo = async (error: string, detail?: unknown): Promise<PublishResult> => {
    // only goes back to draft if everything was deleted; otherwise stays 'publishing' and the Queue offers "Voltar a rascunho"
    if (!(await store.deleteItems(mine).catch(() => false))) {
      return { ok: false, error: "Não foi possível desfazer a publicação. O lote ficou em \"publicando\"; use \"Voltar a rascunho\" na Fila.", detail: { error, detail } };
    }
    await store.revert(jobId);
    return { ok: false, error, detail };
  };
  try {
    for (const level of ["campaign", "adset", "ad"] as const) {
      for (let i = 0; i < rows[level].length; i += 500) {
        const err = await store.insert(rows[level].slice(i, i + 500));
        if (err) return await undo("Não foi possível gravar os itens do lote. Nada foi publicado; tente novamente.", err);
      }
    }
    if (!(await store.finish(jobId, total))) return await undo("Não foi possível enfileirar o lote. Nada foi publicado; tente novamente.");
  } catch (e) {
    return await undo("Não foi possível publicar o lote. Nada foi publicado; tente novamente.", e instanceof Error ? e.message : String(e));
  }
  return { ok: true };
}
