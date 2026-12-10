import "server-only";
import { logActivity } from "@/lib/activity";
import { metaErrorMessage } from "./errors";
import { supabaseStore } from "./store";
import { syncConnection } from "./sync";

// syncs and logs to activity_log; returns the error message (pt-BR) or undefined
export async function syncAndLog(id: string): Promise<string | undefined> {
  try {
    const r = await syncConnection(id, { db: supabaseStore() });
    await logActivity({ action: "conexao.sincronizar", targetType: "connection", targetId: id, result: "ok", detail: r });
    return undefined;
  } catch (e) {
    const error = metaErrorMessage(e, "Falha inesperada na sincronização.");
    await logActivity({ action: "conexao.sincronizar", targetType: "connection", targetId: id, result: "erro", detail: { erro: error } });
    return error;
  }
}
