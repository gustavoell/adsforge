import "server-only";
import { logActivity } from "@/lib/activity";
import { MetaError } from "./client";
import { supabaseStore } from "./store";
import { syncConnection } from "./sync";

// sincroniza e registra no activity_log; devolve a mensagem de erro (pt-BR) ou undefined
export async function syncAndLog(id: string): Promise<string | undefined> {
  try {
    const r = await syncConnection(id, { db: supabaseStore() });
    await logActivity({ action: "conexao.sincronizar", targetType: "connection", targetId: id, result: "ok", detail: r });
    return undefined;
  } catch (e) {
    const erro = e instanceof MetaError ? e.userMessage : "Falha inesperada na sincronização.";
    await logActivity({ action: "conexao.sincronizar", targetType: "connection", targetId: id, result: "erro", detail: { erro } });
    return erro;
  }
}
