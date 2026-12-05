import "server-only";
import { graph as graphReal, MetaError, type GraphOpts } from "./client";

type Graph = <T>(token: string, path: string, opts?: GraphOpts) => Promise<T>;
export type LeadForm = { id: string; name: string; status?: string };

// Formulários instantâneos da página (edge leadgen_forms da Page). A edge pede o token da página, que sai do campo
// access_token da Page lido com o token da conexão (só vem se o perfil tem função na página). Nada disso sai do servidor.
// Só os ATIVOS entram (arquivado não pode ir em anúncio novo); se a Meta recusar o campo status, lista sem ele.
export async function listLeadForms(token: string, appSecret: string | undefined, pageId: string, graph: Graph = graphReal): Promise<LeadForm[]> {
  const page = await graph<{ access_token?: string }>(token, pageId, { params: { fields: "access_token" }, appSecret });
  if (!page.access_token) throw new MetaError("Sem token da página", 10, "permission", "O perfil não tem função nesta página para ler os formulários.");
  const get = (fields: string) => graph<{ data?: LeadForm[] }>(page.access_token!, `${pageId}/leadgen_forms`, { params: { fields, limit: 100 }, appSecret });
  let r: { data?: LeadForm[] };
  try {
    r = await get("id,name,status");
  } catch (e) {
    if (!(e instanceof MetaError && e.kind === "invalid")) throw e;
    r = await get("id,name");
  }
  return (r.data ?? []).filter((f) => !f.status || f.status === "ACTIVE").map((f) => ({ id: f.id, name: f.name ?? f.id, ...(f.status ? { status: f.status } : {}) }));
}
