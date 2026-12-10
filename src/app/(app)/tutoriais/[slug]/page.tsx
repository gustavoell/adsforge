import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { IconArrowLeft, IconClock, IconExternalLink } from "@/components/icons/tabler";
import { IconPlayerTrackNext, IconPlayerTrackPrev } from "@/components/icons/tabler-tutorials";
import { buttonVariants } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { articles, topicArticles, topics } from "../../ajuda/content";
import Loading from "../../loading";
import { CopyLink } from "../copy-link";
import { duration } from "../durations";
import { VideoActions } from "../language";
import { ScrollList } from "../scroll-list";
import { blocksFromText } from "../blocks";
import { backLink } from "../styles";
import { aggregateRatings } from "../ratings";
import { COMMENT_COLUMNS, toComment, COMMENTS_PER_PAGE, type CommentRow } from "../comments-logic";
import { StarRating } from "./star-rating";
import { Comments } from "./comments";

export const metadata: Metadata = { title: "Tutoriais" };

export function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug }));
}

const nav = cn(buttonVariants({ variant: "outline" }), "h-8 flex-1 gap-1.5 px-2.5");

// partialPrefetching: params is read inside Suspense so navigation shows the shell immediately ("encountered URL data" warning)
export default function WatchPage({ params }: { params: Promise<{ slug: string }> }) {
  return <Suspense fallback={<Loading />}><Watch params={params} /></Suspense>;
}

async function Watch({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = articles.find((a) => a.slug === slug);
  if (!article) notFound();
  const topic = topics.find((t) => t.id === article.topic)!;
  const playlist = topicArticles(topic.id);
  const idx = playlist.findIndex((a) => a.slug === slug);
  const prev = playlist[idx - 1];
  const next = playlist[idx + 1];
  const durationLabel = duration(article);
  const blocks = blocksFromText(article.body);

  // ratings (everyone's average + mine) and the 50 most recent comments in Portuguese; RLS limits to members
  await connection(); // per request: ratings, comments and the "now" for dates
  const me = await requireMember();
  const sb = await createClient();
  const [{ data: ratings }, { data: comments, error: commentsError }, { count, error: countError }] = await Promise.all([
    sb.from("tutorial_ratings").select("slug,stars,user_id").eq("slug", slug),
    sb.from("tutorial_comments").select(COMMENT_COLUMNS).eq("slug", slug).eq("lang", "pt").order("created_at", { ascending: false }).limit(COMMENTS_PER_PAGE + 1),
    sb.from("tutorial_comments").select("id", { count: "exact", head: true }).eq("slug", slug).eq("lang", "pt"),
  ]);
  const rating = aggregateRatings(ratings ?? [])[slug] ?? { average: 0, total: 0 };
  const myRating = ratings?.find((n) => n.user_id === me.userId)?.stars ?? 0;
  const rows = (comments ?? []) as CommentRow[];

  return (
    <div className="@container/tutorial-watch flex w-full min-w-0 flex-col gap-4">
      <Link href="/tutoriais" className={backLink}><IconArrowLeft className="size-4" />Voltar para Tutoriais</Link>
      <div className="grid grid-cols-1 items-start gap-6 @4xl/tutorial-watch:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)] @4xl/tutorial-watch:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border bg-muted">
            {article.video ? (
              <video src={article.video} controls preload="metadata" className="absolute inset-0 size-full bg-black" />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                <topic.icon className="size-12 text-primary/50" />
                <p className="text-sm text-muted-foreground">Vídeo em breve — leia o passo a passo abaixo</p>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <h2 className="text-xl leading-snug font-semibold break-words text-foreground">{article.title}</h2>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span className="break-words">{topic.title}</span>
              <span aria-hidden>·</span>
              <span>{idx + 1} de {playlist.length}</span>
              {durationLabel && (
                <>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums"><IconClock className="size-4" /><span className="sr-only">Duração</span>{durationLabel}</span>
                </>
              )}
            </p>
            <StarRating key={slug} slug={slug} media={rating.average} total={rating.total} mine={myRating} />
            <VideoActions>
              <CopyLink />
              {article.video && (
                <a href={article.video} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline" }), "h-8 gap-1.5 px-2.5")}>
                  <IconExternalLink />Abrir em nova aba<span className="sr-only"> (abre em nova aba)</span>
                </a>
              )}
            </VideoActions>
          </div>
        </div>
        <aside className="flex max-h-[30rem] min-w-0 flex-col overflow-hidden rounded-xl border bg-card @4xl/tutorial-watch:col-start-2 @4xl/tutorial-watch:row-span-2 @4xl/tutorial-watch:row-start-1 @4xl/tutorial-watch:max-h-[min(46rem,calc(100dvh-9rem))]">
          <div className="flex flex-col gap-3 border-b p-4">
            <div className="flex flex-col gap-0.5">
              <p className="text-xs font-semibold tracking-wide text-primary uppercase">Playlist</p>
              <h3 className="text-base leading-snug font-semibold break-words">{topic.title}</h3>
              <p className="text-xs text-muted-foreground">Vídeo {idx + 1} de {playlist.length}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {prev ? <Link href={`/tutoriais/${prev.slug}`} className={nav}><IconPlayerTrackPrev />Anterior</Link> : <button type="button" disabled className={nav}><IconPlayerTrackPrev />Anterior</button>}
              {next ? <Link href={`/tutoriais/${next.slug}`} className={nav}>Próximo vídeo<IconPlayerTrackNext /></Link> : <button type="button" disabled className={nav}>Próximo vídeo<IconPlayerTrackNext /></button>}
            </div>
          </div>
          <ScrollList aria-label={`Vídeos da playlist ${topic.title}`} className="relative min-h-0 flex-1 overflow-y-auto p-2">
            {playlist.map((a, i) => {
              const isCurrent = a.slug === slug;
              return (
                <li key={a.slug}>
                  <Link href={`/tutoriais/${a.slug}`} aria-current={isCurrent ? "true" : undefined} className={cn("flex items-start gap-2.5 rounded-lg p-2 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50", isCurrent ? "bg-accent" : "hover:bg-accent/60")}>
                    <span className={cn("w-5 shrink-0 pt-0.5 text-center text-xs tabular-nums", isCurrent ? "font-bold text-primary" : "text-muted-foreground")}>{i + 1}</span>
                    <span className="relative flex aspect-video w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted sm:w-28">
                      <topic.icon className="size-5 text-primary/40" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={cn("text-sm leading-snug break-words", isCurrent ? "font-semibold text-foreground" : "font-medium")}>{a.title}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{duration(a) ?? "Em breve"}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ScrollList>
        </aside>
        <div className="flex min-w-0 flex-col gap-6 @4xl/tutorial-watch:col-start-1 @4xl/tutorial-watch:row-start-2">
          <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-6">
            <h3 className="text-lg font-semibold text-foreground">Passo a passo do vídeo</h3>
            <div className="text-sm text-foreground">
              {blocks.length === 0 && <p className="text-muted-foreground">Este vídeo ainda não tem o passo a passo escrito.</p>}
              {blocks.map((b, i) =>
                "h" in b ? <h4 key={i} className="mt-3 mb-2 text-lg font-semibold">{b.h}</h4>
                : "ul" in b ? <ul key={i} className="mb-4 ml-6 list-disc space-y-1">{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>
                : <p key={i} className="mb-3 leading-relaxed">{b.p}</p>,
              )}
            </div>
          </section>
          <Comments key={slug} slug={slug} items={rows.slice(0, COMMENTS_PER_PAGE).map((r) => toComment(r, me.userId))} total={count ?? 0} hasMore={rows.length > COMMENTS_PER_PAGE} error={!!(commentsError || countError)} now={new Date().toISOString()} />
        </div>
      </div>
    </div>
  );
}
