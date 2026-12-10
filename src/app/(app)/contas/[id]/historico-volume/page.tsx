import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { IconChartBar } from "@/components/icons/tabler";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountVolume } from "../../tools-actions";
import { Volume } from "../../volume";

export const metadata: Metadata = { title: "Contas de Anúncio" };

export default async function VolumeHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const me = await requireMember();
  if (!z.uuid().safeParse(id).success || !canView(me.role, id, me.allowedAccountIds)) notFound();
  const r = await accountVolume(id);
  return (
    // the layout already provides the side padding (the reference's px-4 lg:px-6)
    <div className="space-y-6">
      <header className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10"><IconChartBar className="size-5 text-primary" /></span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Histórico de Volume</h1>
          <p className="text-sm text-muted-foreground">Acompanhe como o AdsForge calcula a sugestão de volume diário pra esta conta.</p>
        </div>
      </header>
      {r.ok
        ? <Volume v={r.v} variant="pagina" />
        : <div className="rounded-xl border border-border bg-card py-8 text-center text-muted-foreground">Não foi possível carregar o histórico de volume desta conta.</div>}
    </div>
  );
}
