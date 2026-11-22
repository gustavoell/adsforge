import type { LucideIcon } from "lucide-react";
import { Construction } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageCard } from "@/components/app/page-card";

// tela reservada no menu para uma função que ainda vai chegar
export function EmConstrucao({ titulo, icon = Construction, texto }: { titulo: string; icon?: LucideIcon; texto?: string }) {
  return (
    <PageCard icon={icon} title={titulo} subtitle="Em breve">
      <EmptyState icon={icon} title="Chega numa próxima versão" text={texto ?? "Essa tela já tem lugar no menu e vai ganhar conteúdo em breve."} />
    </PageCard>
  );
}
