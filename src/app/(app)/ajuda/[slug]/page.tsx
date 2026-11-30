import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Loading from "../../loading";
import { artigos, artigosDoTema, temas } from "../conteudo";

export const metadata: Metadata = { title: "Central de Ajuda" };

export function generateStaticParams() {
  return artigos.map((a) => ({ slug: a.slug }));
}

// partialPrefetching: o params é lido dentro do Suspense, para a navegação mostrar a casca na hora (aviso "encountered URL data")
export default function ArtigoPage({ params }: { params: Promise<{ slug: string }> }) {
  return <Suspense fallback={<Loading />}><Artigo params={params} /></Suspense>;
}

async function Artigo({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const artigo = artigos.find((a) => a.slug === slug);
  if (!artigo) notFound();
  const tema = temas.find((t) => t.id === artigo.tema)!;
  const outros = artigosDoTema(tema.id).filter((a) => a.slug !== slug);

  // agrupa linhas "- " consecutivas numa lista
  const blocos: ({ p: string } | { ul: string[] })[] = [];
  for (const l of artigo.body) {
    if (l.startsWith("- ")) {
      const ult = blocos[blocos.length - 1];
      if (ult && "ul" in ult) ult.ul.push(l.slice(2));
      else blocos.push({ ul: [l.slice(2)] });
    } else blocos.push({ p: l });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/ajuda" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Central de ajuda</Link>
      <article className="rounded-2xl border border-border bg-card p-8">
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-subtle-foreground">{tema.titulo}</p>
        <h2 className="mt-2 text-2xl font-bold">{artigo.titulo}</h2>
        <div className="mt-5 space-y-4 text-sm leading-relaxed text-muted-foreground">
          {blocos.map((b, i) => "p" in b ? <p key={i}>{b.p}</p> : <ul key={i} className="list-disc space-y-1.5 pl-5">{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>)}
        </div>
      </article>
      {outros.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.2em] text-subtle-foreground">Mais em {tema.titulo}</p>
          <ul className="space-y-1.5 text-sm">
            {outros.map((a) => <li key={a.slug}><Link href={`/ajuda/${a.slug}`} className="text-primary hover:underline">{a.titulo}</Link></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
