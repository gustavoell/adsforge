import type { Metadata } from "next";
import Link from "next/link";
import { IconAlertTriangle, IconChevronRight } from "@/components/icons/tabler";
import { UnavailableBadge } from "@/components/unavailable";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Cancelar assinatura" };

// the reference's /settings/billing/cancel: without a paid plan there is nothing to cancel
export default function CancelPage() {
  return (
    <div className="flex w-full flex-col px-4 py-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <nav aria-label="Caminho da página" className="flex flex-wrap items-center gap-2">
          <Link href="/configuracoes/pagamento" className="text-base font-medium text-muted-foreground hover:text-foreground">Assinatura</Link>
          <IconChevronRight className="size-4 text-muted-foreground" />
          <span className="text-base font-semibold">Cancelar assinatura</span>
        </nav>
        <section className="mx-auto flex max-w-xl flex-col items-center rounded-2xl border bg-card px-5 py-8 text-center">
          <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><IconAlertTriangle className="size-6" /></span>
          <h2 className="text-lg font-semibold">Não há assinatura para cancelar</h2>
          <UnavailableBadge className="mt-2" />
          <p className="mt-1 text-sm text-muted-foreground">O AdsForge é uma ferramenta interna e não tem plano pago.</p>
          <Link href="/configuracoes/pagamento" className={buttonVariants({ variant: "outline", className: "mt-6 h-auto min-h-9 px-4 py-2 whitespace-normal" })}>Voltar para Pagamento</Link>
        </section>
      </div>
    </div>
  );
}
