import Link from "next/link";
import { IconArrowLeft } from "@/components/icons/tabler";
import { IconVideoOff } from "@/components/icons/tabler-tutoriais";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { voltar } from "../estilos";

// tutorial inexistente: aviso na própria tela de Tutoriais, como na referência (não o 404 geral do app)
export default function VideoNaoEncontrado() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <Link href="/tutoriais" className={voltar}><IconArrowLeft className="size-4" />Voltar para Tutoriais</Link>
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
        <IconVideoOff className="size-8 text-muted-foreground" />
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">Vídeo não encontrado</h2>
          <p className="text-sm text-muted-foreground">Este tutorial não existe ou não está mais disponível.</p>
        </div>
        <Link href="/tutoriais" className={cn(buttonVariants({ variant: "outline" }), "h-8 px-3")}>Ver todos os tutoriais</Link>
      </div>
    </div>
  );
}
