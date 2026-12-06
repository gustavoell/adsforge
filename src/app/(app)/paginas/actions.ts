"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged } from "@/lib/meta/client";
import { mensagemMeta } from "@/lib/meta/erros";
import { admin } from "@/lib/supabase/admin";

type Res = { ok: true; apagadas: number } | { ok: false; error: string };

// "Deletar Todas": tira as páginas guardadas dos perfis escolhidos (só no AdsForge, sem chamar a Meta).
// Nada referencia pages por chave; o próximo Buscar via API traz de volta as que o perfil ainda acessa
export async function apagarPaginas(connectionIds: string[]): Promise<Res> {
  const m = await requireMember();
  if (m.role !== "dono") return { ok: false, error: "Sem permissão" };
  const ids = z.array(z.uuid()).min(1).max(500).safeParse(connectionIds);
  if (!ids.success) return { ok: false, error: "Perfis inválidos." };
  const { error, count } = await admin().from("pages").delete({ count: "exact" }).in("connection_id", ids.data);
  await logActivity({ action: "paginas.apagar", targetType: "connection", result: error ? "erro" : "ok", detail: { perfis: ids.data.length, apagadas: count ?? 0 } });
  if (error) return { ok: false, error: "Não foi possível remover as páginas." };
  revalidatePath("/paginas");
  return { ok: true, apagadas: count ?? 0 };
}

// filtro "Aptas na conta": ids do Facebook das páginas que a conta pode usar em anúncios, lidos ao vivo da Meta (token só aqui)
export async function paginasAptas(accountId: string): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  const me = await requireMember(); // fora do try: redirect() não pode ser engolido
  if (!z.uuid().safeParse(accountId).success) return { ok: false, error: "Conta inválida." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: "Sem permissão nesta conta." };
  const t = await accountToken(accountId, me, false);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graphPaged<{ id: string }>(t.token, `act_${t.fb.replace(/^act_/, "")}/promote_pages`, { fields: "id", limit: 100 }, { appSecret: t.appSecret, proxy: t.proxy });
    return { ok: true, ids: r.map((p) => p.id) };
  } catch (e) {
    return { ok: false, error: mensagemMeta(e, "Não foi possível ler as páginas da conta.") };
  }
}
