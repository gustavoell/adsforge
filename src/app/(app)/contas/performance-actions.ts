"use server";
import { z } from "zod";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { dailySeries, type InsRow, type DailySeries } from "@/lib/metrics";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged, MetaError } from "@/lib/meta/client";
import { periodPreset } from "@/lib/meta/manage";
import { createClient } from "@/lib/supabase/server";

const input = z.object({ accountId: z.uuid(), days: z.union([z.literal(7), z.literal(14), z.literal(30)]) });

// Meta's last_Nd presets count in the account's time zone; without a valid time zone, UTC
function todayInTimeZone(tz: string | null) {
  const fmt = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  try { return fmt(tz || "UTC"); } catch { return fmt("UTC"); }
}

export async function accountPerformance(
  accountId: string,
  days: 7 | 14 | 30,
): Promise<({ ok: true } & DailySeries) | { ok: false; error: string }> {
  const me = await requireMember(); // outside the try: redirect() must not be swallowed
  if (!input.safeParse({ accountId, days }).success) return { ok: false, error: "Conta ou período inválido." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: "Sem permissão nesta conta." };
  const [t, account] = await Promise.all([
    accountToken(accountId, me, false),
    createClient().then((sb) => sb.from("ad_accounts").select("timezone").eq("id", accountId).maybeSingle()),
  ]);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const rows = await graphPaged<InsRow>(t.token, `act_${t.fb.replace(/^act_/, "")}/insights`, {
      fields: "spend,impressions,clicks,actions", time_increment: 1, date_preset: periodPreset(`${days}d`), limit: 100,
    }, { appSecret: t.appSecret, proxy: t.proxy });
    return { ok: true, ...dailySeries(rows, days, todayInTimeZone((account.data?.timezone as string | null) ?? null)) };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof MetaError
        ? e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
          : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde alguns minutos e tente de novo."
          : e.kind === "permission" ? "O perfil desta conta não tem permissão na Meta para isso. Reconecte o perfil aceitando todas as permissões."
          : e.kind === "temporary" ? "A Meta não respondeu direito; tente de novo."
          : e.userMessage
        : "Falha ao falar com a Meta.",
    };
  }
}
