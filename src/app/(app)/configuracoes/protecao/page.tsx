import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { ProtecaoView, type AlertaLinha, type ProtecaoLinha } from "./protecao-view";

export const metadata: Metadata = { title: "Anti-Spy / Anti-Clone" };

const SEM_TABELA = new Set(["PGRST205", "42P01"]);

export default async function ProtecaoPage() {
  await connection();
  const me = await requireMember();
  const sb = await createClient();

  const [{ data: rows, error }, { data: evs, error: evErr }] = await Promise.all([
    sb
      .from("landing_protections")
      .select("id,name,token,allowed_domains,redirect_url,anti_clone,anti_spy,block_copy,block_iframe,active,created_at")
      .order("created_at", { ascending: false }),
    sb
      .from("landing_clone_events")
      .select("id,protection_id,detected_host,detected_url,kind,hits,first_seen_at,last_seen_at")
      .order("last_seen_at", { ascending: false })
      .limit(100),
  ]);

  const semMigracao = (!!error && SEM_TABELA.has(error.code)) || (!!evErr && SEM_TABELA.has(evErr.code));
  const errOutro = (!!error && !SEM_TABELA.has(error.code)) || (!!evErr && !SEM_TABELA.has(evErr.code));
  if (error && !SEM_TABELA.has(error.code)) console.error("protecao:", error.message);
  if (evErr && !SEM_TABELA.has(evErr.code)) console.error("protecao eventos:", evErr.message);

  const perfis: ProtecaoLinha[] = (rows ?? []).map((r) => ({
    id: r.id,
    nome: r.name,
    token: r.token,
    dominios: r.allowed_domains ?? [],
    redirectUrl: r.redirect_url,
    antiClone: !!r.anti_clone,
    antiSpy: !!r.anti_spy,
    blockCopy: !!r.block_copy,
    blockIframe: !!r.block_iframe,
    ativo: !!r.active,
    criadoEm: r.created_at,
  }));
  const nomePerfil = new Map(perfis.map((p) => [p.id, p.nome]));
  const alertas: AlertaLinha[] = (evs ?? []).map((e) => ({
    id: e.id,
    protectionId: e.protection_id,
    perfilNome: nomePerfil.get(e.protection_id) ?? "Perfil removido",
    host: e.detected_host,
    url: e.detected_url,
    kind: e.kind as "clone" | "iframe" | "spy",
    hits: e.hits,
    vistoEm: e.last_seen_at,
  }));

  const endpointUrl = `${env.APP_URL.replace(/\/+$/, "")}/api/protecao/alerta`;
  return (
    <ProtecaoView
      perfis={perfis}
      alertas={alertas}
      endpointUrl={endpointUrl}
      podeEditar={me.role !== "visualizador"}
      semMigracao={semMigracao}
      erro={errOutro}
    />
  );
}
