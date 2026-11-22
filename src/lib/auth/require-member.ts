import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "./permissions";

// cache(): layout e página da mesma requisição reaproveitam o resultado
export const requireMember = cache(async (): Promise<{ userId: string; role: Role; allowedAccountIds: Set<string> }> => {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  const userId = user?.id;
  if (!userId) redirect("/login");
  const [{ data: member }, { data: rows }] = await Promise.all([
    sb.from("members").select("role").eq("user_id", userId).maybeSingle(),
    sb.from("member_accounts").select("ad_account_id").eq("user_id", userId),
  ]);
  if (!member) redirect("/sem-acesso"); // logado mas sem convite: /login redirecionaria de volta e faria loop
  return {
    userId,
    role: member.role as Role,
    allowedAccountIds: new Set((rows ?? []).map((r) => r.ad_account_id as string)),
  };
});
