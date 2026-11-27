import { randomBytes } from "node:crypto";
import { env } from "@/lib/env";
import { parseSignedRequest } from "@/lib/meta/signed-request";
import { admin } from "@/lib/supabase/admin";

// Data Deletion Callback URL do app na Meta: apaga os perfis (e tokens) dessa pessoa e devolve
// o link de acompanhamento que a Meta mostra a ela. Público no proxy; a origem é provada pela assinatura.
export async function POST(request: Request) {
  const signed = (await request.formData().catch(() => null))?.get("signed_request");
  const sr = typeof signed === "string" ? parseSignedRequest(signed, env.META_APP_SECRET) : null;
  if (!sr) return Response.json({ error: "signed_request inválido" }, { status: 400 });

  const sb = admin();
  // mesmo efeito de "Remover" em Perfis Facebook: contas ficam (connection_id vira null), histórico preservado
  const { data: apagados, error } = await sb.from("connections").delete().eq("kind", "profile").eq("fb_user_id", sr.user_id).select("id");
  if (error) console.error("meta/data-deletion:", error.message);
  const codigo = randomBytes(8).toString("hex");
  // falha na exclusão fica registrada como "erro" (o dono vê no Histórico); sem o registro, o código não teria status
  const { error: logErr } = await sb.from("activity_log").insert({
    user_id: null, actor_name: "Facebook", action: "meta.exclusao_dados", target_type: "connection",
    result: error ? "erro" : "ok", detail: { codigo, perfis: apagados?.length ?? 0 },
  });
  if (logErr) {
    console.error("meta/data-deletion log:", logErr.message);
    return Response.json({ error: "falha ao registrar o pedido" }, { status: 500 });
  }
  return Response.json({ url: `${env.APP_URL}/exclusao-de-dados?codigo=${codigo}`, confirmation_code: codigo });
}
