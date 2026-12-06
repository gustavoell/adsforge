import type { Connection } from "@/lib/db-types";
import type { ConnectionProxyDbPatch } from "@/lib/proxy/resolve";
import type { ProxyConfig } from "@/lib/proxy/types";
import { graph, graphPaged, MetaError } from "./client";
import { erroNosso, mensagemMeta, PERMISSOES_OBRIGATORIAS } from "./erros";
import { addSystemUser } from "./oauth";
import type { Store } from "./store";

// Criação assistida de usuário do sistema a partir de uma conexão "app" (App ID + App Secret + token de um admin da BM).
// Doc: https://developers.facebook.com/docs/marketing-api/system-users/

export type AppCred = { appId: string; appSecret: string; token: string; proxy?: ProxyConfig | null; proxyPatch?: ConnectionProxyDbPatch };
type Deps = { graph?: typeof graph; graphPaged?: typeof graphPaged; db?: Store; createdBy?: string | null };
export type Atribuicao = { ok: number; falha: number; pendente: number };
export type Criado = { connection: Connection; contas: Atribuicao; paginas: Atribuicao };

const MAX_ATIVOS = 50; // shortcut: atribui até 50 contas e 50 páginas por vez (uma chamada cada); acima disso, o resto vai pelo Business Manager

// erro de uma etapa, já em português e dizendo onde parou
async function passo<T>(etapa: string, p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    throw erroNosso(e instanceof MetaError ? e.kind : "unknown", `${etapa}: ${mensagemMeta(e)}`);
  }
}

// BMs em que o dono do token está (GET /me/businesses)
export async function listarBMs(cred: AppCred, deps: Deps = {}): Promise<{ id: string; name: string }[]> {
  const gp = deps.graphPaged ?? graphPaged;
  const bms = await passo("Não deu para listar as BMs", gp<{ id: string; name?: string }>(cred.token, "me/businesses", { fields: "id,name", limit: 100 }, { appSecret: cred.appSecret, proxy: cred.proxy }));
  return bms.map((b) => ({ id: b.id, name: b.name ?? b.id }));
}

// Cria (ou reaproveita, pelo nome) o usuário do sistema Administrador na BM, instala o app, gera o token
// com as permissões obrigatórias, salva a conexão e atribui as contas e páginas da BM a ele.
export async function criarSystemUser(cred: AppCred, input: { bmId: string; nome: string }, deps: Deps = {}): Promise<Criado> {
  const g = deps.graph ?? graph;
  const gp = deps.graphPaged ?? graphPaged;
  const s = cred.appSecret;
  const post = <T>(path: string, params: Record<string, unknown>) => g<T>(cred.token, path, { method: "POST", params, appSecret: s, proxy: cred.proxy });

  // a API não apaga usuário do sistema: tentar de novo reaproveita o que já foi criado com o mesmo nome
  const existentes = await passo("Não deu para ler os usuários do sistema da BM", gp<{ id: string; name?: string; role?: string }>(cred.token, `${input.bmId}/system_users`, { fields: "id,name,role", limit: 100 }, { appSecret: s, proxy: cred.proxy }));
  const achado = existentes.find((u) => u.name === input.nome && u.role === "ADMIN");
  const suId = achado?.id ?? (await passo("Não deu para criar o usuário do sistema", post<{ id: string }>(`${input.bmId}/system_users`, { name: input.nome, role: "ADMIN" }))).id;

  // instalar falha se o app já estiver instalado; se faltar mesmo, a geração do token abaixo diz o motivo
  await post(`${suId}/applications`, { business_app: cred.appId }).catch(() => undefined);
  const { access_token } = await passo(
    "Não deu para gerar o token do usuário do sistema",
    post<{ access_token: string }>(`${suId}/access_tokens`, { business_app: cred.appId, scope: PERMISSOES_OBRIGATORIAS.join(",") }),
  );

  const connection = await passo(
    "Token gerado, mas não deu para salvar o perfil",
    addSystemUser(access_token, { nome: input.nome, appSecret: s, bmId: input.bmId, proxyPatch: cred.proxyPatch }, { graph: g, db: deps.db, createdBy: deps.createdBy, proxy: cred.proxy }),
  );

  // ativos da própria BM para o próprio usuário do sistema; falha numa atribuição não desfaz o resto
  const atribuir = async (lista: string, tasks: string[], comBusiness: boolean): Promise<Atribuicao> => {
    const ids = (await gp<{ id: string }>(cred.token, `${input.bmId}/${lista}`, { fields: "id", limit: 100 }, { appSecret: s, proxy: cred.proxy }).catch(() => null))?.map((a) => a.id);
    if (!ids) return { ok: 0, falha: 0, pendente: -1 }; // -1: não deu nem para listar
    const r = { ok: 0, falha: 0, pendente: Math.max(0, ids.length - MAX_ATIVOS) };
    for (const id of ids.slice(0, MAX_ATIVOS)) {
      const feito = await post(`${id}/assigned_users`, { user: suId, tasks, ...(comBusiness ? { business: input.bmId } : {}) }).then(() => true, () => false);
      r[feito ? "ok" : "falha"]++;
    }
    return r;
  };
  const contas = await atribuir("owned_ad_accounts", ["MANAGE", "ADVERTISE", "ANALYZE"], true);
  const paginas = await atribuir("owned_pages", ["ADVERTISE", "ANALYZE"], false);
  return { connection, contas, paginas };
}

// texto final para a tela: o que foi atribuído e o que falta fazer no Business Manager
export function resumoAtivos(contas: Atribuicao, paginas: Atribuicao): string {
  const parte = (a: Atribuicao, um: string, varios: string) => `${a.ok} ${a.ok === 1 ? um : varios}`;
  const falta = [contas, paginas].some((a) => a.falha > 0 || a.pendente !== 0);
  return `Usuário do sistema criado e conectado. Atribuídas a ele: ${parte(contas, "conta de anúncio", "contas de anúncio")} e ${parte(paginas, "página", "páginas")} da BM.`
    + (falta ? " Algumas contas ou páginas não foram atribuídas: termine em Business Manager › Usuários do sistema › Atribuir ativos." : "")
    + " Pixels e catálogos, se for usar, atribua no Business Manager.";
}
