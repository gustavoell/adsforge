import { Suspense } from "react";
import { Sidebar } from "@/components/sidebar";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";

async function Shell({ children }: { children: React.ReactNode }) {
  const { userId, role } = await requireMember();
  const sb = await createClient();
  const { data: m } = await sb.from("members").select("name").eq("user_id", userId).single();
  return (
    <div className="flex min-h-screen">
      <Sidebar isDono={role === "dono"} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-end gap-3 border-b px-4">
          <span className="text-sm text-muted-foreground">{m?.name}</span>
          <ThemeToggle />
          <SignOutButton />
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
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
