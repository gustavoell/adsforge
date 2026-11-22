import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { PixelsView, type PixelRow } from "./pixels-view";

export default async function PixelsPage() {
  await connection(); // dados por requisição
  const sb = await createClient(); // RLS: só pixels de contas liberadas ao membro
  const [{ data: pixels }, { data: contas }] = await Promise.all([
    sb.from("pixels").select("ad_account_id,fb_pixel_id,name").order("name"),
    sb.from("ad_accounts").select("id,name,nickname,fb_account_id"),
  ]);
  const conta = new Map((contas ?? []).map((c) => [c.id as string, c]));
  const rows: PixelRow[] = (pixels ?? []).map((p) => {
    const c = conta.get(p.ad_account_id);
    return { key: `${p.ad_account_id}:${p.fb_pixel_id}`, id: p.fb_pixel_id, name: p.name, account: (c?.nickname || c?.name || "—") as string, accountId: ((c?.fb_account_id as string) ?? "").replace(/^act_/, "") };
  });
  return <PixelsView rows={rows} />;
}
