import { z } from "zod";
import { requireMember } from "@/lib/auth/require-member";
import { connectionAuth } from "@/lib/meta/catalogs";
import { graph } from "@/lib/meta/client";

// foto do perfil do Facebook: o token fica no servidor; o navegador recebe só um 302 para o CDN da Meta
const nada = (s: number) => new Response(null, { status: 404, headers: { "Cache-Control": `private, max-age=${s}` } });
// só CDN da Meta (fbsbx/fbcdn): o redirecionamento nunca aponta para outro host
const daMeta = (u: string) => /^https:\/\/[a-z0-9.-]+\.(fbsbx\.com|fbcdn\.net)\//.test(u);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireMember();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return nada(86400);
  const a = await connectionAuth(id);
  if (!a) return nada(3600);
  if (a.proxy && "blocked" in a.proxy) return nada(60);
  try {
    const r = await graph<{ data?: { url?: string } }>(a.token, "me/picture", { params: { redirect: false, width: 100, height: 100 }, appSecret: a.appSecret, proxy: a.proxy });
    const url = r.data?.url;
    if (!url || !daMeta(url)) return nada(3600);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=86400" } });
  } catch {
    return nada(3600); // token vencido ou sem foto: a tela mostra a inicial
  }
}
