import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, PlayCircle } from "lucide-react";
import { artigos, artigosDoTema, temas } from "../../ajuda/conteudo";
import Loading from "../../loading";
import { CopiarLink } from "../copiar-link";

export const metadata: Metadata = { title: "Tutoriais" };

export function generateStaticParams() {
  return artigos.map((a) => ({ slug: a.slug }));
}

const btn = "inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-border bg-secondary text-sm font-medium hover:bg-muted";

// partialPrefetching: o params é lido dentro do Suspense, para a navegação mostrar a casca na hora (aviso "encountered URL data")
export default function AssistirPage({ params }: { params: Promise<{ slug: string }> }) {
  return <Suspense fallback={<Loading />}><Assistir params={params} /></Suspense>;
}

async function Assistir({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const artigo = artigos.find((a) => a.slug === slug);
  if (!artigo) notFound();
  const tema = temas.find((t) => t.id === artigo.tema)!;
  const lista = artigosDoTema(tema.id);
  const idx = lista.findIndex((a) => a.slug === slug);
  const ant = lista[idx - 1];
  const prox = lista[idx + 1];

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
    <div className="space-y-4">
      <Link href="/tutoriais" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Voltar para Tutoriais</Link>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          {artigo.video ? (
            <video src={artigo.video} controls preload="metadata" className="aspect-video w-full rounded-2xl border border-border bg-black" />
          ) : (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-black/60">
              <tema.icon className="size-12 text-primary/50" />
              <p className="text-sm text-muted-foreground">Vídeo em breve — leia o passo a passo abaixo</p>
            </div>
          )}
          <h2 className="text-xl font-bold">{artigo.titulo}</h2>
          <p className="text-sm text-muted-foreground">{tema.titulo} · {idx + 1} de {lista.length}</p>
          <div><CopiarLink /></div>
          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="mb-3 font-semibold">Passo a passo do vídeo</h3>
            <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              {blocos.map((b, i) => "p" in b ? <p key={i}>{b.p}</p> : <ul key={i} className="list-disc space-y-1.5 pl-5">{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>)}
            </div>
          </section>
        </div>
        <aside className="h-fit rounded-2xl border border-border bg-card p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-subtle-foreground">Playlist</p>
          <h3 className="mt-1 font-semibold">{tema.titulo}</h3>
          <p className="text-xs text-muted-foreground">Vídeo {idx + 1} de {lista.length}</p>
          <div className="mt-3 flex gap-2">
            {ant ? <Link href={`/tutoriais/${ant.slug}`} className={btn}>« Anterior</Link> : <span className={`${btn} pointer-events-none opacity-50`}>« Anterior</span>}
            {prox ? <Link href={`/tutoriais/${prox.slug}`} className={btn}>Próximo vídeo »</Link> : <span className={`${btn} pointer-events-none opacity-50`}>Próximo vídeo »</span>}
          </div>
          <ol className="mt-3 max-h-[60vh] space-y-1 overflow-y-auto">
            {lista.map((a, i) => (
              <li key={a.slug}>
                <Link href={`/tutoriais/${a.slug}`} aria-current={a.slug === slug ? "true" : undefined} className={`flex items-center gap-3 rounded-lg p-2 text-sm hover:bg-secondary ${a.slug === slug ? "bg-primary/15 font-medium" : ""}`}>
                  <span className="w-4 shrink-0 text-center text-xs text-subtle-foreground">{i + 1}</span>
                  <span className="flex aspect-video w-24 shrink-0 items-center justify-center rounded-md border border-border bg-gradient-to-br from-muted to-background">
                    {a.video ? <PlayCircle className="size-5 text-primary" /> : <tema.icon className="size-5 text-primary/40" />}
                  </span>
                  <span className="min-w-0">{a.titulo}</span>
                </Link>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}
