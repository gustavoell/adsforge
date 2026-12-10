import { Suspense } from "react";
import { connection } from "next/server";
import { HeaderTitle } from "@/components/header-title";
import { HelpBubble } from "@/components/help-bubble";
import { BottomBar, Sidebar, SidebarProvider, SidebarToggle } from "@/components/sidebar";
import { HelpPill, NotificationsBell, ExpiredTokens, UsagePill, UserMenu } from "@/components/top-menus";
import { requireMember } from "@/lib/auth/require-member";
import { actionLabel, targetTypeLabel } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";

async function Shell({ children }: { children: React.ReactNode }) {
  await connection(); // everything here is per request (session, dates): do not prerender
  const { userId, role } = await requireMember();
  const sb = await createClient();
  const now = new Date();
  const [{ data: m }, { data: { user } }, { data: log }, { data: conns }] = await Promise.all([
    sb.from("members").select("name").eq("user_id", userId).single(),
    sb.auth.getUser(),
    sb.from("activity_log").select("id,action,target_type,result,created_at,actor_name").order("created_at", { ascending: false }).limit(10),
    sb.from("connections").select("status,token_expires_at"),
  ]);
  // reference "N tokens expirados" badge: profile marked as expired by the sync or whose token has already expired
  const expiredCount = (conns ?? []).filter((c) => c.status === "expired" || (!!c.token_expires_at && Date.parse(c.token_expires_at) <= now.getTime())).length;
  const notices = (log ?? []).map((r) => ({
    id: r.id as string, ok: r.result === "ok", at: r.created_at as string,
    title: `${actionLabel(r.action, r.result)} · ${targetTypeLabel(r.target_type)}`,
    text: (r.actor_name as string | null) ?? "",
  }));
  // dark frame with the content area "floating" with rounded corners (≥768px); on mobile it fills the screen and navigation moves to the bottom bar.
  // fixed height (not max-h-svh): with the 8px margin the window would scroll 16px and get a scrollbar, and the Base UI scroll lock would shift fixed elements
  // relative: absolutely positioned children (e.g. the sr-only help text) stay inside the scroll area and don't stretch the document
  return (
    <SidebarProvider>
      <div className="flex min-h-screen bg-sidebar">
        <Sidebar isOwner={role === "dono"} />
        <div className="relative flex h-svh min-w-0 flex-1 flex-col overflow-y-auto bg-background md:my-2 md:mr-2 md:h-[calc(100svh-1rem)] md:rounded-[14px] md:border md:border-border">
          <header className="sticky top-0 z-50 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-3 backdrop-blur md:rounded-t-[14px] md:px-6">
            <SidebarToggle />
            <HeaderTitle />
            <span className="flex-1" />
            <span className="hidden md:contents"><HelpPill /></span>
            {expiredCount > 0 && <ExpiredTokens n={expiredCount} />}
            <span className="hidden md:contents"><UsagePill /></span>
            <NotificationsBell items={notices} />
            <UserMenu name={m?.name ?? ""} email={user?.email ?? ""} role={role} />
          </header>
          {/* flex column: the main card (flex-1) stretches to the bottom of the screen; on mobile there is room left for the bottom bar */}
          <main className="flex flex-1 flex-col p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:p-6 2xl:p-8 3xl:p-10">{children}</main>
        </div>
        <BottomBar />
        <HelpBubble name={m?.name ?? ""} />
      </div>
    </SidebarProvider>
  );
}

// cacheComponents: cookie (session) access must stay inside Suspense
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    // as in the reference: until the shell arrives, only a 48px ring spinning in the center of the screen
    <Suspense fallback={<div role="status" aria-label="Carregando" className="flex min-h-screen items-center justify-center"><div className="size-12 animate-spin rounded-full border-b-2 border-primary" /></div>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
