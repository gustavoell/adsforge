import { z } from "zod";
import { requireMember } from "@/lib/auth/require-member";
import { connectionAuth } from "@/lib/meta/catalogs";
import { graph } from "@/lib/meta/client";

// Facebook profile photo: the token stays on the server; the browser only gets a 302 to Meta's CDN
const none = (s: number) => new Response(null, { status: 404, headers: { "Cache-Control": `private, max-age=${s}` } });
// Meta CDN only (fbsbx/fbcdn): the redirect never points to another host
const isMetaCdn = (u: string) => /^https:\/\/[a-z0-9.-]+\.(fbsbx\.com|fbcdn\.net)\//.test(u);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireMember();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return none(86400);
  const a = await connectionAuth(id);
  if (!a) return none(3600);
  if (a.proxy && "blocked" in a.proxy) return none(60);
  try {
    const r = await graph<{ data?: { url?: string } }>(a.token, "me/picture", { params: { redirect: false, width: 100, height: 100 }, appSecret: a.appSecret, proxy: a.proxy });
    const url = r.data?.url;
    if (!url || !isMetaCdn(url)) return none(3600);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=86400" } });
  } catch {
    return none(3600); // expired token or no photo: the screen shows the initial
  }
}
