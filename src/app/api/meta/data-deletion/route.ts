import { randomBytes } from "node:crypto";
import { env } from "@/lib/env";
import { parseSignedRequest } from "@/lib/meta/signed-request";
import { admin } from "@/lib/supabase/admin";

// Meta app Data Deletion Callback URL: deletes this person's profiles (and tokens) and returns
// the tracking link Meta shows them. Public in the proxy; the origin is proven by the signature.
export async function POST(request: Request) {
  const signed = (await request.formData().catch(() => null))?.get("signed_request");
  const sr = typeof signed === "string" ? parseSignedRequest(signed, env.META_APP_SECRET) : null;
  if (!sr) return Response.json({ error: "signed_request inválido" }, { status: 400 });

  const sb = admin();
  // same effect as "Remover" in Perfis Facebook: accounts stay (connection_id becomes null), history preserved
  const { data: deleted, error } = await sb.from("connections").delete().eq("kind", "profile").eq("fb_user_id", sr.user_id).select("id");
  if (error) console.error("meta/data-deletion:", error.message);
  const code = randomBytes(8).toString("hex");
  // a deletion failure is recorded as "erro" (the owner sees it in History); without the record, the code would have no status
  const { error: logErr } = await sb.from("activity_log").insert({
    user_id: null, actor_name: "Facebook", action: "meta.exclusao_dados", target_type: "connection",
    result: error ? "erro" : "ok", detail: { codigo: code, perfis: deleted?.length ?? 0 },
  });
  if (logErr) {
    console.error("meta/data-deletion log:", logErr.message);
    return Response.json({ error: "falha ao registrar o pedido" }, { status: 500 });
  }
  return Response.json({ url: `${env.APP_URL}/exclusao-de-dados?codigo=${code}`, confirmation_code: code });
}
