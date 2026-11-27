import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { HeaderTitle } from "@/components/header-title";
import { Sidebar } from "@/components/sidebar";
import { HelpPill, NotificationsBell, UsagePill, UserMenu } from "@/components/top-menus";
import { requireMember } from "@/lib/auth/require-member";
import { actionLabel, tipoLabel } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";

async function Shell({ children }: { children: React.ReactNode }) {
  await connection(); // tudo aqui é por requisição (sessão, datas): não pré-renderizar
  const { userId, role } = await requireMember();
  const sb = await createClient();
  const now = new Date();
  const inicioMes = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const [{ data: m }, { data: { user } }, { data: log }, { count: noMes }] = await Promise.all([
    sb.from("members").select("name").eq("user_id", userId).single(),
    sb.auth.getUser(),
    sb.from("activity_log").select("id,action,target_type,result,created_at,actor_name").order("created_at", { ascending: false }).limit(10),
    // anúncios criados no mês (no lugar do medidor de plano da referência)
    sb.from("bulk_items").select("id,bulk_jobs!inner(deleted_at)", { count: "exact", head: true }).is("bulk_jobs.deleted_at", null).eq("level", "ad").eq("status", "done").gte("started_at", inicioMes),
  ]);
  const notices = (log ?? []).map((r) => ({
    id: r.id as string, ok: r.result === "ok", at: r.created_at as string,
    text: `${r.actor_name ? `${r.actor_name}: ` : ""}${actionLabel(r.action)} · ${tipoLabel(r.target_type)}${r.result === "erro" ? " (erro)" : ""}`,
  }));
  // moldura escura com a área de conteúdo "flutuando" arredondada, como no painel de referência
  return (
    <div className="flex min-h-screen bg-sidebar">
      <Sidebar isDono={role === "dono"} />
      <div className="my-2 mr-2 flex min-w-0 flex-1 flex-col rounded-[14px] border border-border bg-background">
        <header className="sticky top-0 z-20 flex h-12 items-center gap-2 rounded-t-[14px] border-b border-border bg-background/60 px-6 backdrop-blur">
          <HeaderTitle />
          <span className="flex-1" />
          <HelpPill />
          <UsagePill count={noMes ?? 0} />
          <NotificationsBell items={notices} />
          <UserMenu name={m?.name ?? ""} email={user?.email ?? ""} role={role} adsNoMes={noMes ?? 0} />
        </header>
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
      <Link href="/ajuda" aria-label="Ajuda" className="fixed right-6 bottom-6 z-30 flex size-11 items-center justify-center rounded-full bg-[#25d366] text-white shadow-lg shadow-black/40 transition-transform hover:scale-105">
        <MessageCircle className="size-5" />
      </Link>
    </div>
  );
}

// cacheComponents: o acesso a cookies (sessão) precisa ficar dentro de Suspense
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Carregando...</div>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
