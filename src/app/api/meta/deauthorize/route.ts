import { env } from "@/lib/env";
import { parseSignedRequest } from "@/lib/meta/signed-request";
import { admin } from "@/lib/supabase/admin";

// Deauthorize Callback URL do app na Meta: a pessoa removeu o app no Facebook, então o token dela morreu.
// Público no proxy (a Meta chama sem sessão); quem prova a origem é a assinatura do signed_request.
export async function POST(request: Request) {
  const signed = (await request.formData().catch(() => null))?.get("signed_request");
  const sr = typeof signed === "string" ? parseSignedRequest(signed, env.META_APP_SECRET) : null;
  if (!sr) return Response.json({ error: "signed_request inválido" }, { status: 400 });

  const { error } = await admin()
    .from("connections")
    .update({ status: "expired", last_error: "Acesso removido no Facebook" })
    .eq("kind", "profile")
    .eq("fb_user_id", sr.user_id);
  if (error) {
    console.error("meta/deauthorize:", error.message);
    return Response.json({ error: "falha ao registrar" }, { status: 500 });
  }
  return Response.json({});
}
