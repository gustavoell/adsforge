import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { SignOutButton } from "@/components/sign-out-button";

export const metadata: Metadata = { title: "Sem acesso" };

export default function SemAcessoPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6">
        <Logo />
        <p>Sua conta ainda não tem acesso. Peça ao dono para te convidar.</p>
        <SignOutButton />
      </div>
    </main>
  );
}
