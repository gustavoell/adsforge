import { Suspense } from "react";
import { connection } from "next/server";
import { HeaderTitle } from "@/components/header-title";
import { HelpBubble } from "@/components/help-bubble";
import { Sidebar, SidebarProvider, SidebarToggle } from "@/components/sidebar";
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
    title: `${actionLabel(r.action)} · ${tipoLabel(r.target_type)}${r.result === "erro" ? " (erro)" : ""}`,
    text: (r.actor_name as string | null) ?? "",
  }));
  // moldura escura com a área de conteúdo "flutuando" arredondada, como no painel de referência:
  // página curta estica até a tela (menos a margem de 8px), sem barra na janela; página longa fica em no máximo
  // 100svh com rolagem dentro dela e, com a margem, passa 16px da janela, que ganha a própria barra, como na referência.
  // relative: os absolutos de dentro (ex.: sr-only das ajudas) ficam presos à área de rolagem e não esticam o documento
  return (
    <SidebarProvider>
      <div className="flex min-h-screen bg-sidebar">
        <Sidebar isDono={role === "dono"} />
        <div className="relative flex max-h-svh min-w-0 flex-1 flex-col overflow-y-auto bg-background shadow-sm md:my-2 md:mr-2 md:rounded-[14px]">
          <header className="sticky top-0 z-50 flex h-12 shrink-0 items-center gap-2 border-b border-border bg-background/60 px-3 backdrop-blur md:rounded-t-[14px] md:px-6">
            <SidebarToggle />
            <HeaderTitle />
            <span className="flex-1" />
            <HelpPill />
            <UsagePill count={noMes ?? 0} />
            <NotificationsBell items={notices} />
            <UserMenu name={m?.name ?? ""} email={user?.email ?? ""} role={role} adsNoMes={noMes ?? 0} />
          </header>
          <main className="flex-1 p-4 lg:p-6">{children}</main>
        </div>
        <HelpBubble name={m?.name ?? ""} />
      </div>
    </SidebarProvider>
  );
}

// cacheComponents: o acesso a cookies (sessão) precisa ficar dentro de Suspense
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    // como na referência: até a casca chegar, só um anel de 48px girando no centro da tela
    <Suspense fallback={<div role="status" aria-label="Carregando" className="flex min-h-screen items-center justify-center bg-sidebar"><div className="size-12 animate-spin rounded-full border-b-2 border-primary" /></div>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
