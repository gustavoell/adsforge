import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "./permissions";

export async function requireMember(): Promise<{ userId: string; role: Role; allowedAccountIds: Set<string> }> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: member } = await sb.from("members").select("role").eq("user_id", user.id).maybeSingle();
  if (!member) redirect("/sem-acesso"); // logado mas sem convite: /login redirecionaria de volta e faria loop
  const { data: rows } = await sb.from("member_accounts").select("ad_account_id").eq("user_id", user.id);
  return {
    userId: user.id,
    role: member.role as Role,
    allowedAccountIds: new Set((rows ?? []).map((r) => r.ad_account_id as string)),
  };
}
