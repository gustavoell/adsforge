import { NextResponse, type NextRequest } from "next/server";
import { confirmTarget, parseConfirm } from "@/lib/auth/confirm";
import { createClient } from "@/lib/supabase/server";

// Supabase email templates (Authentication > Email Templates) must point here:
//   invite:       {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite
//   reset:        {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery
//   change email: {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change
// (the default link uses the implicit flow, with tokens in the URL hash, which the server can't see).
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
