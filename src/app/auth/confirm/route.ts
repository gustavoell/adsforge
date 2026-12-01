import { NextResponse, type NextRequest } from "next/server";
import { confirmTarget, parseConfirm } from "@/lib/auth/confirm";
import { createClient } from "@/lib/supabase/server";

// Os templates de e-mail do Supabase (Authentication > Email Templates) precisam apontar para cá:
//   convite:    {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite
//   redefinir:  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery
//   trocar e-mail: {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change
// (o link padrão usa o fluxo implícito, com tokens no hash da URL, que o servidor não enxerga).
export async function GET(request: NextRequest) {
  const parsed = parseConfirm(request.nextUrl.searchParams);
  let ok = false;
  if (parsed) {
    const sb = await createClient();
    const { error } = await sb.auth.verifyOtp({ token_hash: parsed.tokenHash, type: parsed.type });
    ok = !error;
  }
  return NextResponse.redirect(new URL(confirmTarget(ok, parsed?.type), request.url));
}
