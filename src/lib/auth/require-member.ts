import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "./permissions";

// cache(): layout and page of the same request reuse the result
export const requireMember = cache(async (): Promise<{ userId: string; role: Role; allowedAccountIds: Set<string> }> => {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  const userId = user?.id;
  if (!userId) redirect("/login");
  const [{ data: member }, { data: rows }] = await Promise.all([
    sb.from("members").select("role").eq("user_id", userId).maybeSingle(),
    sb.from("member_accounts").select("ad_account_id").eq("user_id", userId),
  ]);
  if (!member) redirect("/sem-acesso"); // logged in but not invited: /login would redirect back and loop
  return {
    userId,
    role: member.role as Role,
    allowedAccountIds: new Set((rows ?? []).map((r) => r.ad_account_id as string)),
  };
});
