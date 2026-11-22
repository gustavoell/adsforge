import { Suspense } from "react";
import { connection } from "next/server";
import { HeaderTitle } from "@/components/header-title";
import { Sidebar } from "@/components/sidebar";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";

async function Shell({ children }: { children: React.ReactNode }) {
  await connection(); // tudo aqui é por requisição (sessão, datas): não pré-renderizar
  const { userId, role } = await requireMember();
  const sb = await createClient();
  const { data: m } = await sb.from("members").select("name").eq("user_id", userId).single();
  return (
    <div className="flex min-h-screen">
      <Sidebar isDono={role === "dono"} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-card px-[18px]">
          <HeaderTitle />
          <span className="flex-1" />
          <ThemeToggle />
          <SignOutButton />
          <span className="bg-brand ml-1 flex size-8 items-center justify-center rounded-full text-xs font-semibold text-white" title={m?.name ?? ""}>
            {(m?.name ?? "?").split(/\s+/).map((p: string) => p[0]).slice(0, 2).join("").toUpperCase()}
          </span>
        </header>
        <main className="flex-1 p-4 lg:p-5">{children}</main>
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
