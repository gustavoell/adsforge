"use server";
import { z } from "zod";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { serieDiaria, type InsRow, type SerieDiaria } from "@/lib/metricas";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged, MetaError } from "@/lib/meta/client";
import { periodPreset } from "@/lib/meta/manage";
import { createClient } from "@/lib/supabase/server";

const entrada = z.object({ accountId: z.uuid(), dias: z.union([z.literal(7), z.literal(14), z.literal(30)]) });

// os presets last_Nd da Meta contam no fuso da conta; sem fuso válido, UTC
function hojeNoFuso(tz: string | null) {
  const fmt = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  try { return fmt(tz || "UTC"); } catch { return fmt("UTC"); }
}

export async function desempenhoConta(
  accountId: string,
  dias: 7 | 14 | 30,
): Promise<({ ok: true } & SerieDiaria) | { ok: false; error: string }> {
  const me = await requireMember(); // fora do try: redirect() não pode ser engolido
  if (!entrada.safeParse({ accountId, dias }).success) return { ok: false, error: "Conta ou período inválido." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: "Sem permissão nesta conta." };
  const [t, conta] = await Promise.all([
    accountToken(accountId, me, false),
    createClient().then((sb) => sb.from("ad_accounts").select("timezone").eq("id", accountId).maybeSingle()),
  ]);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const rows = await graphPaged<InsRow>(t.token, `act_${t.fb.replace(/^act_/, "")}/insights`, {
      fields: "spend,impressions,clicks,actions", time_increment: 1, date_preset: periodPreset(`${dias}d`), limit: 100,
    }, { appSecret: t.appSecret, proxy: t.proxy });
    return { ok: true, ...serieDiaria(rows, dias, hojeNoFuso((conta.data?.timezone as string | null) ?? null)) };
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
