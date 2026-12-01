import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { IconArrowLeft, IconClock, IconExternalLink } from "@/components/icons/tabler";
import { IconPlayerTrackNext, IconPlayerTrackPrev } from "@/components/icons/tabler-tutoriais";
import { buttonVariants } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { artigos, artigosDoTema, temas } from "../../ajuda/conteudo";
import Loading from "../../loading";
import { CopiarLink } from "../copiar-link";
import { duracao } from "../duracoes";
import { AcoesVideo } from "../idioma";
import { ListaRolada } from "../lista-rolada";
import { blocosDoTexto } from "../blocos";
import { voltar } from "../estilos";
import { agregarNotas } from "../avaliacoes";
import { COLUNAS_COMENTARIO, paraComentario, POR_PAGINA, type LinhaComentario } from "../comentarios-logica";
import { Avaliacao } from "./avaliacao";
import { Comentarios } from "./comentarios";

export const metadata: Metadata = { title: "Tutoriais" };

export function generateStaticParams() {
  return artigos.map((a) => ({ slug: a.slug }));
}

const nav = cn(buttonVariants({ variant: "outline" }), "h-8 flex-1 gap-1.5 px-2.5");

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
  const dur = duracao(artigo);
  const blocos = blocosDoTexto(artigo.body);

  // notas (média de todos + a minha) e os 50 comentários mais recentes em português; o RLS limita a membros
  await connection(); // pedido a pedido: notas, comentários e o "agora" das datas
  const me = await requireMember();
  const sb = await createClient();
  const [{ data: notas }, { data: coms, error: eComs }, { count, error: eTotal }] = await Promise.all([
    sb.from("tutorial_ratings").select("slug,stars,user_id").eq("slug", slug),
    sb.from("tutorial_comments").select(COLUNAS_COMENTARIO).eq("slug", slug).eq("lang", "pt").order("created_at", { ascending: false }).limit(POR_PAGINA + 1),
    sb.from("tutorial_comments").select("id", { count: "exact", head: true }).eq("slug", slug).eq("lang", "pt"),
  ]);
  const nota = agregarNotas(notas ?? [])[slug] ?? { media: 0, total: 0 };
  const minha = notas?.find((n) => n.user_id === me.userId)?.stars ?? 0;
  const linhas = (coms ?? []) as LinhaComentario[];

  return (
    <div className="@container/tutorial-watch flex w-full min-w-0 flex-col gap-4">
      <Link href="/tutoriais" className={voltar}><IconArrowLeft className="size-4" />Voltar para Tutoriais</Link>
      <div className="grid grid-cols-1 items-start gap-6 @4xl/tutorial-watch:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)] @4xl/tutorial-watch:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border bg-muted">
            {artigo.video ? (
              <video src={artigo.video} controls preload="metadata" className="absolute inset-0 size-full bg-black" />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                <tema.icon className="size-12 text-primary/50" />
                <p className="text-sm text-muted-foreground">Vídeo em breve — leia o passo a passo abaixo</p>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <h2 className="text-xl leading-snug font-semibold break-words text-foreground">{artigo.titulo}</h2>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span className="break-words">{tema.titulo}</span>
              <span aria-hidden>·</span>
              <span>{idx + 1} de {lista.length}</span>
              {dur && (
                <>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums"><IconClock className="size-4" /><span className="sr-only">Duração</span>{dur}</span>
                </>
              )}
            </p>
            <Avaliacao key={slug} slug={slug} media={nota.media} total={nota.total} minha={minha} />
            <AcoesVideo>
              <CopiarLink />
              {artigo.video && (
                <a href={artigo.video} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline" }), "h-8 gap-1.5 px-2.5")}>
                  <IconExternalLink />Abrir em nova aba<span className="sr-only"> (abre em nova aba)</span>
                </a>
              )}
            </AcoesVideo>
          </div>
        </div>
        <aside className="flex max-h-[30rem] min-w-0 flex-col overflow-hidden rounded-xl border bg-card @4xl/tutorial-watch:col-start-2 @4xl/tutorial-watch:row-span-2 @4xl/tutorial-watch:row-start-1 @4xl/tutorial-watch:max-h-[min(46rem,calc(100dvh-9rem))]">
          <div className="flex flex-col gap-3 border-b p-4">
            <div className="flex flex-col gap-0.5">
              <p className="text-xs font-semibold tracking-wide text-primary uppercase">Playlist</p>
              <h3 className="text-base leading-snug font-semibold break-words">{tema.titulo}</h3>
              <p className="text-xs text-muted-foreground">Vídeo {idx + 1} de {lista.length}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {ant ? <Link href={`/tutoriais/${ant.slug}`} className={nav}><IconPlayerTrackPrev />Anterior</Link> : <button type="button" disabled className={nav}><IconPlayerTrackPrev />Anterior</button>}
              {prox ? <Link href={`/tutoriais/${prox.slug}`} className={nav}>Próximo vídeo<IconPlayerTrackNext /></Link> : <button type="button" disabled className={nav}>Próximo vídeo<IconPlayerTrackNext /></button>}
            </div>
          </div>
          <ListaRolada aria-label={`Vídeos da playlist ${tema.titulo}`} className="relative min-h-0 flex-1 overflow-y-auto p-2">
            {lista.map((a, i) => {
              const atual = a.slug === slug;
              return (
                <li key={a.slug}>
                  <Link href={`/tutoriais/${a.slug}`} aria-current={atual ? "true" : undefined} className={cn("flex items-start gap-2.5 rounded-lg p-2 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50", atual ? "bg-accent" : "hover:bg-accent/60")}>
                    <span className={cn("w-5 shrink-0 pt-0.5 text-center text-xs tabular-nums", atual ? "font-bold text-primary" : "text-muted-foreground")}>{i + 1}</span>
                    <span className="relative flex aspect-video w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted sm:w-28">
                      <tema.icon className="size-5 text-primary/40" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={cn("text-sm leading-snug break-words", atual ? "font-semibold text-foreground" : "font-medium")}>{a.titulo}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{duracao(a) ?? "Em breve"}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ListaRolada>
        </aside>
        <div className="flex min-w-0 flex-col gap-6 @4xl/tutorial-watch:col-start-1 @4xl/tutorial-watch:row-start-2">
          <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-6">
            <h3 className="text-lg font-semibold text-foreground">Passo a passo do vídeo</h3>
            <div className="text-sm text-foreground">
              {blocos.length === 0 && <p className="text-muted-foreground">Este vídeo ainda não tem o passo a passo escrito.</p>}
              {blocos.map((b, i) =>
                "h" in b ? <h4 key={i} className="mt-3 mb-2 text-lg font-semibold">{b.h}</h4>
                : "ul" in b ? <ul key={i} className="mb-4 ml-6 list-disc space-y-1">{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>
                : <p key={i} className="mb-3 leading-relaxed">{b.p}</p>,
              )}
            </div>
          </section>
          <Comentarios key={slug} slug={slug} itens={linhas.slice(0, POR_PAGINA).map((r) => paraComentario(r, me.userId))} total={count ?? 0} mais={linhas.length > POR_PAGINA} erro={!!(eComs || eTotal)} agora={new Date().toISOString()} />
        </div>
      </div>
    </div>
  );
}
