"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { mensagemCatalogo, validarNomeCatalogo } from "@/lib/meta/catalog-rules";
import { connectionAuth, createCatalog, listBusinesses } from "@/lib/meta/catalogs";

export type ResultadoCatalogo = { ok: true; id: string } | { ok: false; error: string };
const falha = (error: string): ResultadoCatalogo => ({ ok: false, error });

export async function criarCatalogo(input: { connectionId: string; businessId: string; name: string }): Promise<ResultadoCatalogo> {
  const me = await requireMember();
  if (me.role !== "dono") return falha("Só o dono pode criar catálogos.");
  const p = z.object({ connectionId: z.uuid(), businessId: z.string().regex(/^\d+$/), name: z.string() }).safeParse(input);
  if (!p.success) return falha("Dados inválidos.");
  const erroNome = validarNomeCatalogo(p.data.name);
  if (erroNome) return falha(erroNome);
  const name = p.data.name.trim();
  const a = await connectionAuth(p.data.connectionId);
  if (!a) return falha("Perfil não encontrado.");
  let id: string;
  try {
    // a BM precisa ser uma das que o perfil enxerga
    if (!(await listBusinesses(a)).some((b) => b.id === p.data.businessId)) return falha("Esta BM não pertence ao perfil escolhido.");
    id = await createCatalog(a, p.data.businessId, name);
  } catch (e) {
    const erro = mensagemCatalogo(e);
    await logActivity({ action: "catalogo.criar", targetType: "catalog", result: "erro", detail: { bm: p.data.businessId, nome: name, erro } });
    return falha(erro);
  }
  await logActivity({ action: "catalogo.criar", targetType: "catalog", targetId: id, result: "ok", detail: { bm: p.data.businessId, nome: name, conexao: a.id } });
  return { ok: true, id };
}
