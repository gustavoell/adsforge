import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Dica } from "@/components/dica";
import { IconPlayerPlay } from "@/components/icons/tabler";
import { IconMoodEmpty } from "@/components/icons/tabler-ajuda";
import { cn } from "@/lib/utils";
import { BotaoSuporte } from "../ajuda-busca";
import { artigos, artigosDoTema, minutosDeLeitura, norm, temas } from "../conteudo";
import { azul, cinza, LinhaArtigo, mono, Pulso, titulo, Trilha, Vazio } from "../partes";
import { Feedback } from "./feedback";
import { Indice } from "./indice";

export const metadata: Metadata = { title: "Central de Ajuda" };

export function generateStaticParams() {
  return artigos.map((a) => ({ slug: a.slug }));
}

type P = { params: Promise<{ slug: string }> };

// esqueleto da referência enquanto o artigo carrega
const esqueleto = (
  <div className="flex flex-col gap-4">
    <Pulso className="h-3 w-64" />
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-8">
      <div className="flex flex-col gap-4 rounded-[14px] border px-5 py-6 sm:px-10 sm:pt-8">
        {["h-9 w-3/4", "h-4 w-2/3", "h-3 w-48", "mt-4 h-4 w-full", "h-4 w-full", "h-4 w-5/6"].map((c) => <Pulso key={c} className={c} />)}
      </div>
      <div className="hidden flex-col gap-3 lg:flex"><Pulso className="h-[120px] rounded-[14px]" /><Pulso className="h-[110px] rounded-[14px]" /></div>
    </div>
  </div>
);

// partialPrefetching: o params é lido dentro do Suspense, para a navegação mostrar a casca na hora (aviso "encountered URL data")
export default function ArtigoPage({ params }: P) {
  return <Suspense fallback={esqueleto}><Artigo params={params} /></Suspense>;
}

const ancora = (t: string) => norm(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function Artigo({ params }: P) {
  const { slug } = await params;
  const artigo = artigos.find((a) => a.slug === slug);
  if (!artigo) return <Vazio icone={IconMoodEmpty} titulo="Artigo não encontrado" />;
  const tema = temas.find((t) => t.id === artigo.tema)!;
  const outros = artigosDoTema(tema.id).filter((a) => a.slug !== slug);

  // agrupa linhas "- " consecutivas numa lista; "## " vira subtítulo com âncora
  const blocos: ({ p: string } | { ul: string[] } | { h: string; id: string })[] = [];
  for (const l of artigo.body) {
    if (l.startsWith("- ")) {
      const ult = blocos[blocos.length - 1];
      if (ult && "ul" in ult) ult.ul.push(l.slice(2));
      else blocos.push({ ul: [l.slice(2)] });
    } else if (l.startsWith("## ")) blocos.push({ h: l.slice(3), id: ancora(l.slice(3)) });
    else blocos.push({ p: l });
  }
  const subtitulos = blocos.filter((b) => "h" in b);

  return (
    <div className="flex flex-col gap-4">
      <Trilha itens={[{ rotulo: "Central de Ajuda", href: "/ajuda" }, { rotulo: tema.titulo, href: `/ajuda/tema/${tema.id}` }]} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-8">
        <article className="min-w-0 rounded-[14px] border bg-card px-5 py-6 text-card-foreground sm:px-10 sm:pt-8 sm:pb-9">
          <h2 className={cn("text-[30px] leading-[1.15] break-words", titulo)}>{artigo.titulo}</h2>
          <p className="mt-2.5 text-base break-words text-muted-foreground">{artigo.resumo}</p>
          <div className={cn("mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] tracking-[0.08em]", mono, cinza)}>
            <span>Atualizado em {artigo.atualizado.split("-").reverse().join("/")}</span>
            <span>{minutosDeLeitura(artigo)} min de leitura</span>
          </div>
          {artigo.video && (
            <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-muted-foreground">
              <IconPlayerPlay className="size-4" />Prefere ver em vídeo?
              <Link href={`/tutoriais/${artigo.slug}`} className={cn("font-semibold hover:underline", azul)}>Assistir em Tutoriais</Link>
            </p>
          )}
          <div className="mt-6 text-[14.5px] text-muted-foreground [&_strong]:font-bold [&_strong]:text-foreground">
            {blocos.map((b, i) =>
              "h" in b ? <h2 key={i} id={b.id} className={cn("mt-7 mb-3 scroll-mt-24 text-[19px] text-foreground first:mt-0", titulo, "tracking-[-0.02em]")}>{b.h}</h2>
              : "p" in b ? <p key={i} className="mb-3 leading-relaxed">{b.p}</p>
              : <ul key={i} className="mb-4 ml-6 list-disc space-y-1">{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>,
            )}
          </div>
          <Feedback key={artigo.slug} slug={artigo.slug} />
          {outros.length > 0 && (
            <section aria-labelledby="ajuda-relacionados" className="mt-5">
              <h3 id="ajuda-relacionados" className={cn("mb-1.5 text-[11px] tracking-[0.16em]", mono, cinza)}>Relacionados</h3>
              <ul className="-mx-5">{outros.map((a) => <LinhaArtigo key={a.slug} a={a} />)}</ul>
            </section>
          )}
        </article>
        <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-18 lg:self-start">
          {subtitulos.length > 0 && <Indice itens={subtitulos.map((b) => ({ id: b.id, rotulo: b.h }))} />}
          <div className="flex flex-col gap-3 rounded-[14px] border bg-card p-[18px] text-card-foreground">
            <p className="text-sm font-bold">Ainda com dúvida?</p>
            {/* o AdsForge não tem chat que receba o nome do artigo: a dica diz só o que acontece */}
            <Dica text="Abre o painel de atendimento."><BotaoSuporte className="w-full" /></Dica>
          </div>
        </aside>
      </div>
    </div>
  );
}
