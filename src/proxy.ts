import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// privacidade/exclusão e os callbacks da Meta: o robô e os callbacks da Meta chegam sem sessão; /api/mcp autentica pela chave de acesso; /api/protecao/alerta autentica pelo token do perfil de proteção
const PUBLIC = ["/login", "/esqueci-senha", "/definir-senha", "/auth/confirm", "/privacidade", "/exclusao-de-dados", "/api/meta/deauthorize", "/api/meta/data-deletion", "/api/mcp", "/api/protecao/alerta"];

// renova a sessão e manda para /login quem não está logado
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  if (!user &&!PUBLIC.some((p) => request.nextUrl.pathname.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  // quem já entrou e abre /login (ou o membro que abre /sem-acesso) vai para o app; só GET, porque a server action do login
  // (reivindicarDono) posta em /login já com a sessão. Sem laço: o requireMember só manda para /sem-acesso quem não é membro
  const path = request.nextUrl.pathname;
  const membro = async () => !!(await sb.from("members").select("user_id").eq("user_id", user!.id).maybeSingle()).data;
  if (user && request.method === "GET" && (path === "/login" || (path === "/sem-acesso" && (await membro())))) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => r.cookies.set(c)); // sessão renovada acima
    return r;
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
