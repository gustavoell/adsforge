import "server-only";
import { graph as graphReal, MetaError, type GraphOpts } from "./client";

type Graph = <T>(token: string, path: string, opts?: GraphOpts) => Promise<T>;
export type LeadForm = { id: string; name: string; status?: string };

// The page's instant forms (the Page's leadgen_forms edge). The edge requires the page token, which comes from the Page's
// access_token field read with the connection token (only present if the profile has a role on the page). None of it leaves the server.
// Only ACTIVE ones are included (archived can't go into a new ad); if Meta rejects the status field, list without it.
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
