import type { Connection } from "@/lib/db-types";
import type { ConnectionProxyDbPatch } from "@/lib/proxy/resolve";
import type { ProxyConfig } from "@/lib/proxy/types";
import { graph, graphPaged, MetaError } from "./client";
import { localError, metaErrorMessage, REQUIRED_PERMISSIONS } from "./errors";
import { addSystemUser } from "./oauth";
import type { Store } from "./store";

// Assisted system user creation from an "app" connection (App ID + App Secret + token of a BM admin).
// Doc: https://developers.facebook.com/docs/marketing-api/system-users/

export type AppCred = { appId: string; appSecret: string; token: string; proxy?: ProxyConfig | null; proxyPatch?: ConnectionProxyDbPatch };
type Deps = { graph?: typeof graph; graphPaged?: typeof graphPaged; db?: Store; createdBy?: string | null };
export type AssignmentResult = { ok: number; falha: number; pendente: number };
export type SystemUserCreated = { connection: Connection; accounts: AssignmentResult; pages: AssignmentResult };

const MAX_ASSETS = 50; // shortcut: assigns up to 50 accounts and 50 pages at a time (one call each); beyond that, the rest goes through Business Manager

// error from a step, already in Portuguese and saying where it stopped
async function step<T>(stepLabel: string, p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    throw localError(e instanceof MetaError ? e.kind : "unknown", `${stepLabel}: ${metaErrorMessage(e)}`);
  }
}

// BMs the token owner belongs to (GET /me/businesses)
export async function listBms(cred: AppCred, deps: Deps = {}): Promise<{ id: string; name: string }[]> {
  const gp = deps.graphPaged ?? graphPaged;
  const bms = await step("Não deu para listar as BMs", gp<{ id: string; name?: string }>(cred.token, "me/businesses", { fields: "id,name", limit: 100 }, { appSecret: cred.appSecret, proxy: cred.proxy }));
  return bms.map((b) => ({ id: b.id, name: b.name ?? b.id }));
}

// Creates (or reuses, by name) the Admin system user in the BM, installs the app, generates the token
// with the required permissions, saves the connection and assigns the BM's accounts and pages to it.
export async function createSystemUser(cred: AppCred, input: { bmId: string; name: string }, deps: Deps = {}): Promise<SystemUserCreated> {
  const g = deps.graph ?? graph;
  const gp = deps.graphPaged ?? graphPaged;
  const s = cred.appSecret;
  const post = <T>(path: string, params: Record<string, unknown>) => g<T>(cred.token, path, { method: "POST", params, appSecret: s, proxy: cred.proxy });

  // the API doesn't delete system users: retrying reuses the one already created with the same name
  const existing = await step("Não deu para ler os usuários do sistema da BM", gp<{ id: string; name?: string; role?: string }>(cred.token, `${input.bmId}/system_users`, { fields: "id,name,role", limit: 100 }, { appSecret: s, proxy: cred.proxy }));
  const found = existing.find((u) => u.name === input.name && u.role === "ADMIN");
  const suId = found?.id ?? (await step("Não deu para criar o usuário do sistema", post<{ id: string }>(`${input.bmId}/system_users`, { name: input.name, role: "ADMIN" }))).id;

  // installing fails if the app is already installed; if it's really missing, the token generation below says why
  await post(`${suId}/applications`, { business_app: cred.appId }).catch(() => undefined);
  const { access_token } = await step(
    "Não deu para gerar o token do usuário do sistema",
    post<{ access_token: string }>(`${suId}/access_tokens`, { business_app: cred.appId, scope: REQUIRED_PERMISSIONS.join(",") }),
  );

  const connection = await step(
    "Token gerado, mas não deu para salvar o perfil",
    addSystemUser(access_token, { name: input.name, appSecret: s, bmId: input.bmId, proxyPatch: cred.proxyPatch }, { graph: g, db: deps.db, createdBy: deps.createdBy, proxy: cred.proxy }),
  );

  // the BM's own assets to its own system user; a failed assignment doesn't undo the rest
  const assign = async (edge: string, tasks: string[], withBusiness: boolean): Promise<AssignmentResult> => {
    const ids = (await gp<{ id: string }>(cred.token, `${input.bmId}/${edge}`, { fields: "id", limit: 100 }, { appSecret: s, proxy: cred.proxy }).catch(() => null))?.map((a) => a.id);
    if (!ids) return { ok: 0, falha: 0, pendente: -1 }; // -1: couldn't even list
    const r = { ok: 0, falha: 0, pendente: Math.max(0, ids.length - MAX_ASSETS) };
    for (const id of ids.slice(0, MAX_ASSETS)) {
      const assigned = await post(`${id}/assigned_users`, { user: suId, tasks, ...(withBusiness ? { business: input.bmId } : {}) }).then(() => true, () => false);
      r[assigned ? "ok" : "falha"]++;
    }
    return r;
  };
  const accounts = await assign("owned_ad_accounts", ["MANAGE", "ADVERTISE", "ANALYZE"], true);
  const pages = await assign("owned_pages", ["ADVERTISE", "ANALYZE"], false);
  return { connection, accounts, pages };
}

// final text for the screen: what was assigned and what's left to do in Business Manager
export function assetsSummary(accounts: AssignmentResult, pages: AssignmentResult): string {
  const part = (a: AssignmentResult, singular: string, plural: string) => `${a.ok} ${a.ok === 1 ? singular : plural}`;
  const incomplete = [accounts, pages].some((a) => a.falha > 0 || a.pendente !== 0);
  return `Usuário do sistema criado e conectado. Atribuídas a ele: ${part(accounts, "conta de anúncio", "contas de anúncio")} e ${part(pages, "página", "páginas")} da BM.`
    + (incomplete ? " Algumas contas ou páginas não foram atribuídas: termine em Business Manager › Usuários do sistema › Atribuir ativos." : "")
    + " Pixels e catálogos, se for usar, atribua no Business Manager.";
}
