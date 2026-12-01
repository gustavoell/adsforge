import type { Metadata } from "next";
import { Suspense } from "react";
import { IconMoodEmpty } from "@/components/icons/tabler-ajuda";
import { cn } from "@/lib/utils";
import { BuscaCompacta } from "../../ajuda-busca";
import { artigosDoTema, temas } from "../../conteudo";
import { cinza, contagem, LateralTemas, LinhaArtigo, mono, NaoAchou, Pulso, titulo, Trilha, Vazio } from "../../partes";

export const metadata: Metadata = { title: "Central de Ajuda" };

export function generateStaticParams() {
  return temas.map((t) => ({ slug: t.id }));
}

type P = { params: Promise<{ slug: string }> };

// partialPrefetching: busca e lateral ficam na casca; a coluna lê o params dentro do Suspense e mostra o esqueleto da referência enquanto carrega
export default function TemaPage({ params }: P) {
  return (
    <div className="flex flex-col gap-5">
      <BuscaCompacta />
      <div className="grid gap-5 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-[26px]">
        <LateralTemas />
        <div className="flex min-w-0 flex-col gap-6">
          <Suspense fallback={<div className="flex flex-col gap-5"><Pulso className="h-3 w-48" /><Pulso className="h-9 w-72" /><Pulso className="h-[180px] rounded-[14px]" /><Pulso className="h-[140px] rounded-[14px]" /></div>}>
            <Coluna params={params} />
          </Suspense>
          <NaoAchou />
        </div>
      </div>
    </div>
  );
}

async function Coluna({ params }: P) {
  const { slug } = await params;
  const tema = temas.find((t) => t.id === slug);
  if (!tema) return <Vazio icone={IconMoodEmpty} titulo="Tema não encontrado" />;
  const lista = artigosDoTema(tema.id);
  // o AdsForge não divide os temas em seções: os artigos do tema ficam numa seção só, com o nome do tema
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Trilha itens={[{ rotulo: "Central de Ajuda", href: "/ajuda" }, { rotulo: tema.titulo }]} />
        <h2 className={cn("text-[30px] leading-tight break-words", titulo)}>{tema.titulo}</h2>
      </div>
      <section id={tema.id} aria-labelledby={`secao-${tema.id}`} className="scroll-mt-24 overflow-hidden rounded-[14px] border bg-card text-card-foreground">
        <div className="flex items-baseline justify-between gap-3 px-5 pt-4 pb-3">
          <h3 id={`secao-${tema.id}`} className="text-base font-bold break-words">{tema.titulo}</h3>
          <p className={cn("shrink-0 text-[10.5px] tracking-[0.12em]", mono, cinza)}>{contagem(lista.length, "artigo", "artigos")}</p>
        </div>
        <ul>{lista.map((a) => <LinhaArtigo key={a.slug} a={a} />)}</ul>
      </section>
    </div>
  );
}
