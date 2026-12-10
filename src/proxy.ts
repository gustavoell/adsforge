import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// privacy/deletion and Meta callbacks: the crawler and Meta callbacks arrive without a session; /api/mcp authenticates with the access key; /api/protecao/alerta authenticates with the protection profile token
const PUBLIC = ["/login", "/esqueci-senha", "/definir-senha", "/auth/confirm", "/privacidade", "/exclusao-de-dados", "/api/meta/deauthorize", "/api/meta/data-deletion", "/api/mcp", "/api/protecao/alerta"];

// renews the session and sends whoever isn't logged in to /login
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
  // whoever is logged in and opens /login (or a member opening /sem-acesso) goes to the app; GET only, because the login server action
  // (claimOwnership) posts to /login already holding the session. No loop: requireMember only sends non-members to /sem-acesso
  const path = request.nextUrl.pathname;
  const isMember = async () => !!(await sb.from("members").select("user_id").eq("user_id", user!.id).maybeSingle()).data;
  if (user && request.method === "GET" && (path === "/login" || (path === "/sem-acesso" && (await isMember())))) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => r.cookies.set(c)); // session renewed above
    return r;
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
