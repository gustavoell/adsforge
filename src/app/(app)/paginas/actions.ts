"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged } from "@/lib/meta/client";
import { mensagemMeta } from "@/lib/meta/erros";
import { createPagePool, deletePagePool, setPagesBlacklist, updatePagePool } from "@/lib/paginas-pools";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Res = { ok: true; apagadas: number } | { ok: false; error: string };

const SEM_PERMISSAO = "Sem permissão para alterar páginas ou pools.";

async function getWriter() {
  const me = await requireMember();
  return me.role === "visualizador" ? null : me;
}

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
  revalidatePath("/criar-campanha");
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

export async function alterarBlacklistPaginas(
  pageIds: string[],
  blacklisted: boolean,
): Promise<{ ok: true; updated: number } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: SEM_PERMISSAO };
  const sb = await createClient();
  const res = await setPagesBlacklist(sb, { pageIds, blacklisted });
  await logActivity({
    action: blacklisted ? "paginas.blacklist" : "paginas.unblacklist",
    targetType: "page",
    result: res.ok ? "ok" : "erro",
    detail: res.ok ? { count: res.updated } : { error: res.error },
  });
  if (!res.ok) return res;
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return res;
}

export async function criarPoolPaginas(
  input: unknown,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: SEM_PERMISSAO };
  const sb = await createClient();
  const res = await createPagePool(sb, input, me.userId);
  await logActivity({
    action: "paginas.pool_criar",
    targetType: "page_pool",
    targetId: res.ok ? res.id : undefined,
    result: res.ok ? "ok" : "erro",
    detail: res.ok ? undefined : { error: res.error },
  });
  if (!res.ok) return res;
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return res;
}

export async function atualizarPoolPaginas(
  poolId: string,
  input: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: SEM_PERMISSAO };
  const sb = await createClient();
  const res = await updatePagePool(sb, poolId, input);
  await logActivity({
    action: "paginas.pool_editar",
    targetType: "page_pool",
    targetId: poolId,
    result: res.ok ? "ok" : "erro",
    detail: res.ok ? undefined : { error: res.error },
  });
  if (!res.ok) return res;
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return res;
}

export async function excluirPoolPaginas(
  poolId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: SEM_PERMISSAO };
  const sb = await createClient();
  const res = await deletePagePool(sb, poolId);
  await logActivity({
    action: "paginas.pool_excluir",
    targetType: "page_pool",
    targetId: poolId,
    result: res.ok ? "ok" : "erro",
    detail: res.ok ? undefined : { error: res.error },
  });
  if (!res.ok) return res;
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return res;
}
