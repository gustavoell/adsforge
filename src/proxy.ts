import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// privacidade/exclusão e os callbacks da Meta: o robô e os callbacks da Meta chegam sem sessão
const PUBLIC = ["/login", "/definir-senha", "/auth/confirm", "/privacidade", "/exclusao-de-dados", "/api/meta/deauthorize", "/api/meta/data-deletion"];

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
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
