import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { RejeitadosView } from "./rejeitados-view";

export const metadata: Metadata = { title: "Contas de Anúncio" };

export default async function RejeitadosPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const me = await requireMember();
  if (!z.uuid().safeParse(id).success || !canView(me.role, id, me.allowedAccountIds)) notFound();
  return <RejeitadosView id={id} />;
}
