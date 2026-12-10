import Link from "next/link";
import { cn } from "@/lib/utils";

// body of the reference 404 screen; the version without the menu (src/app/not-found.tsx) fills the whole screen
export function Page404({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center", className)}>
      <p className="text-6xl font-bold tracking-tight text-muted-foreground/40">404</p>
      <h1 className="text-xl font-semibold">Página não encontrada</h1>
      <p className="max-w-md text-sm text-muted-foreground">A página que você procura não existe ou foi movida.</p>
      <Link href="/dashboard" className="mt-2 inline-flex items-center rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90">Voltar ao início</Link>
    </div>
  );
}
