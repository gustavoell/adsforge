import { GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";

// vídeo de visão geral do AdsForge (public/tutoriais/visao-geral.webm, gravado do próprio app)
export function OnboardingVideo({ className }: { className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-primary/50 bg-card p-5 shadow-[0_0_30px_-8px] shadow-primary/40", className)}>
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary/15 text-primary"><GraduationCap className="size-4" /></span>
        <h2 className="text-[16px] font-semibold">Visão geral do AdsForge</h2>
        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-primary uppercase">Assista antes de usar</span>
      </header>
      <p className="mb-3 text-[14px] text-muted-foreground">Um passeio de 2 minutos: perfis, ativos, mídia, criar campanha, fila e configurações.</p>
      <video src="/tutoriais/visao-geral.webm" controls preload="metadata" className="aspect-video w-full rounded-xl border border-border bg-black" />
    </section>
  );
}
