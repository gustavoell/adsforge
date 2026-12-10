import { Suspense } from "react";
import { connection } from "next/server";
import { HeaderTitle } from "@/components/header-title";
import { HelpBubble } from "@/components/help-bubble";
import { BarraInferior, Sidebar, SidebarProvider, SidebarToggle } from "@/components/sidebar";
import { HelpPill, NotificationsBell, TokensExpirados, UsagePill, UserMenu } from "@/components/top-menus";
import { requireMember } from "@/lib/auth/require-member";
import { actionLabel, tipoLabel } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";

async function Shell({ children }: { children: React.ReactNode }) {
  await connection(); // tudo aqui é por requisição (sessão, datas): não pré-renderizar
  const { userId, role } = await requireMember();
  const sb = await createClient();
  const now = new Date();
  const [{ data: m }, { data: { user } }, { data: log }, { data: conns }] = await Promise.all([
    sb.from("members").select("name").eq("user_id", userId).single(),
    sb.auth.getUser(),
    sb.from("activity_log").select("id,action,target_type,result,created_at,actor_name").order("created_at", { ascending: false }).limit(10),
    sb.from("connections").select("status,token_expires_at"),
  ]);
  // selo "N tokens expirados" da referência: perfil marcado como vencido pela sincronização ou com o token já vencido
  const vencidos = (conns ?? []).filter((c) => c.status === "expired" || (!!c.token_expires_at && Date.parse(c.token_expires_at) <= now.getTime())).length;
  const notices = (log ?? []).map((r) => ({
    id: r.id as string, ok: r.result === "ok", at: r.created_at as string,
    title: `${actionLabel(r.action, r.result)} · ${tipoLabel(r.target_type)}`,
    text: (r.actor_name as string | null) ?? "",
  }));
  // moldura escura com a área de conteúdo "flutuando" arredondada (≥768px); no celular ocupa a tela e a navegação vai para a barra inferior.
  // altura fixa (não max-h-svh): com a margem de 8px a janela rolaria 16px e ganharia barra, e a trava do Base UI moveria o que é fixo
  // relative: os absolutos de dentro (ex.: sr-only das ajudas) ficam presos à área de rolagem e não esticam o documento
  return (
    <SidebarProvider>
      <div className="flex min-h-screen bg-sidebar">
        <Sidebar isDono={role === "dono"} />
        <div className="relative flex h-svh min-w-0 flex-1 flex-col overflow-y-auto bg-background md:my-2 md:mr-2 md:h-[calc(100svh-1rem)] md:rounded-[14px] md:border md:border-border">
          <header className="sticky top-0 z-50 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-3 backdrop-blur md:rounded-t-[14px] md:px-6">
            <SidebarToggle />
            <HeaderTitle />
            <span className="flex-1" />
            <span className="hidden md:contents"><HelpPill /></span>
            {vencidos > 0 && <TokensExpirados n={vencidos} />}
            <span className="hidden md:contents"><UsagePill /></span>
            <NotificationsBell items={notices} />
            <UserMenu name={m?.name ?? ""} email={user?.email ?? ""} role={role} />
          </header>
          {/* coluna flex: o cartão principal (flex-1) estica até o fim da tela; no celular sobra espaço para a barra inferior */}
          <main className="flex flex-1 flex-col p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:p-6 2xl:p-8 3xl:p-10">{children}</main>
        </div>
        <BarraInferior />
        <HelpBubble name={m?.name ?? ""} />
      </div>
    </SidebarProvider>
  );
}

// cacheComponents: o acesso a cookies (sessão) precisa ficar dentro de Suspense
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    // como na referência: até a casca chegar, só um anel de 48px girando no centro da tela
    <Suspense fallback={<div role="status" aria-label="Carregando" className="flex min-h-screen items-center justify-center"><div className="size-12 animate-spin rounded-full border-b-2 border-primary" /></div>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
