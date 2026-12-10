import "server-only";
import { createClient } from "@/lib/supabase/server";

type Input = { action: string; targetType: string; targetId?: string; result: "ok" | "erro"; detail?: unknown };

// uses the user's session (RLS requires user_id = auth.uid()); a logging failure never breaks the action
export async function logActivity(input: Input): Promise<void> {
  try {
    const sb = await createClient();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    const { data: m } = await sb.from("members").select("name").eq("user_id", user.id).maybeSingle();
    const { error } = await sb.from("activity_log").insert({
      user_id: user.id,
      actor_name: m?.name ?? null,
      action: input.action,
      target_type: input.targetType,
      target_id: input.targetId ?? null,
      result: input.result,
      detail: input.detail ?? null,
    });
    if (error) console.error("logActivity:", error.message);
  } catch (e) {
    console.error("logActivity:", e);
  }
}
