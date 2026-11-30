import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { connectionAuth } from "@/lib/meta/catalogs";
import { graphIds } from "@/lib/meta/pixels";
import { createClient } from "@/lib/supabase/server";
import { situacaoPixel, type ContaAlvo, type Situacao } from "./pixel-rules";
import { PixelsView, type PixelRow } from "./pixels-view";

export const metadata: Metadata = { title: "Pixels" };

export default async function PixelsPage() {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sb = await createClient(); // RLS: só pixels de contas liberadas ao membro
  const [{ data: pixels }, { data: contas }, { data: conexoes }] = await Promise.all([
    sb.from("pixels").select("ad_account_id,fb_pixel_id,name").order("name"),
    sb.from("ad_accounts").select("id,name,nickname,fb_account_id,connection_id,status").order("name"),
    sb.from("connections").select("name").order("name"), // colunas explícitas: token_enc nunca sai do servidor
  ]);
  const perfis = (conexoes ?? []).map((c) => c.name as string);
  const conta = new Map((contas ?? []).map((c) => [c.id as string, c]));
  // leitura ao vivo e barata (?ids= em lote, por conexão): situação do pixel e BM da conta; se falhar, fica sem o dado
  const grupos = new Map<string, { pixels: Set<string>; contas: string[] }>();
  const grupo = (id: string) => grupos.get(id) ?? grupos.set(id, { pixels: new Set(), contas: [] }).get(id)!;
  for (const c of contas ?? []) if (c.connection_id) grupo(c.connection_id).contas.push(c.fb_account_id);
  const vistos = new Set<string>();
  for (const p of pixels ?? []) {
    const cid = conta.get(p.ad_account_id)?.connection_id;
    if (cid && !vistos.has(p.fb_pixel_id)) { vistos.add(p.fb_pixel_id); grupo(cid).pixels.add(p.fb_pixel_id); }
  }
  const situacao: Record<string, Situacao> = {};
  const bmDe: Record<string, { id: string; name: string }> = {};
  const falhas: string[] = []; // perfis sem leitura (token vencido, Meta fora do ar): o topo avisa, em vez de dizer só "Lido às"
  await Promise.all([...grupos].map(async ([cid, g]) => {
    const a = await connectionAuth(cid);
    if (!a) { falhas.push(cid); return; }
    await Promise.all([
      graphIds<{ last_fired_time?: string }>(a, [...g.pixels], "last_fired_time")
        .then((r) => { for (const [id, v] of Object.entries(r)) situacao[id] = situacaoPixel(v.last_fired_time); }, () => { falhas.push(cid); }),
      graphIds<{ business?: { id: string; name: string } }>(a, g.contas, "business{id,name}")
        .then((r) => { for (const [id, v] of Object.entries(r)) if (v.business) bmDe[id] = v.business; }, () => { falhas.push(cid); }),
    ]);
  }));

  const rows: PixelRow[] = (pixels ?? []).map((p) => {
    const c = conta.get(p.ad_account_id);
    return {
      key: `${p.ad_account_id}:${p.fb_pixel_id}`, id: p.fb_pixel_id, name: p.name, account: (c?.nickname || c?.name || "—") as string,
      accountId: ((c?.fb_account_id as string) ?? "").replace(/^act_/, ""), bm: bmDe[c?.fb_account_id as string]?.name ?? null, ativa: c?.status === "ativa",
    };
  });
  const alvos: ContaAlvo[] = (contas ?? []).map((c) => ({
    fb: (c.fb_account_id as string).replace(/^act_/, ""), name: (c.nickname || c.name) as string,
    bmId: bmDe[c.fb_account_id]?.id ?? null, bmName: bmDe[c.fb_account_id]?.name ?? null, ativa: c.status === "ativa",
  }));
  return <PixelsView rows={rows} contas={alvos} situacao={situacao} dono={me.role === "dono"} perfis={perfis} lidoEm={new Date().toISOString()} falhou={falhas.length > 0} />;
}
