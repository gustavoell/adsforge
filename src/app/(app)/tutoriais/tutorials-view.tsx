"use client";

import Link from "next/link";
import { Suspense, use, useState } from "react";
import { IconPlayerPlay, IconSearch } from "@/components/icons/tabler";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { topicArticles, norm, topics } from "../ajuda/content";
import { formatRating, type RatingStats } from "./ratings";
import { duration } from "./durations";
import { IconStarFilled } from "./icons";
import { LanguageToggle, PtOnlyBadge, useLanguage } from "./language";

// the card's average rating, only when the video has ratings (as in the reference)
function CardRating({ ratings, slug }: { ratings: Promise<Record<string, RatingStats>>; slug: string }) {
  const n = use(ratings)[slug];
  if (!n?.total) return null;
  const m = formatRating(n.average);
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
      <span id={`tutorial-${slug}-rating`} className="inline-flex items-center gap-0.5 tabular-nums">
        <IconStarFilled className="size-3 text-warning" />
        <span aria-hidden>{m}</span>
        <span className="sr-only">Nota média {m} de 5, {n.total} {n.total === 1 ? "avaliação" : "avaliações"}</span>
      </span>
    </p>
  );
}

export function TutorialsView({ ratings: ratings }: { ratings: Promise<Record<string, RatingStats>> }) {
  const [q, setQ] = useState("");
  const [lang, setLang] = useLanguage();
  const term = norm(q.trim());
  const sections = topics
    .map((t, i) => ({ t, n: i + 1, videos: topicArticles(t.id).filter((a) => !term || norm(a.title).includes(term)) }))
    .filter((s) => s.videos.length > 0);

  return (
    <div className="@container/tutorials flex w-full min-w-0 flex-col gap-8">
      <div className="flex flex-col gap-4 @3xl/tutorials:flex-row @3xl/tutorials:items-center @3xl/tutorials:justify-end">
        <div className="flex flex-col gap-3 @md/tutorials:flex-row @md/tutorials:items-center">
          <form role="search" className="relative w-full @md/tutorials:w-72" onSubmit={(e) => e.preventDefault()}>
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              aria-label="Buscar tutoriais pelo título"
              placeholder="Buscar tutoriais"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }}
              className="h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 pl-9 text-base shadow-xs md:text-sm transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </form>
          <LanguageToggle lang={lang} onChange={setLang} />
        </div>
      </div>
      {sections.length === 0 ? (
        <div role="status" className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
          <IconSearch className="size-8 text-muted-foreground" />
          <div className="flex flex-col gap-1">
            <p className="text-base font-semibold text-foreground">Nenhum vídeo encontrado</p>
            <p className="text-sm break-words text-muted-foreground">Nenhum título tem “{q.trim()}”. Tente outra palavra.</p>
          </div>
          <button type="button" onClick={() => setQ("")} className={cn(buttonVariants({ variant: "outline" }), "h-8 px-3")}>Limpar busca</button>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {sections.map(({ t, n, videos }) => (
            <section key={t.id} aria-label={t.title} className="overflow-hidden rounded-xl border bg-card text-card-foreground">
              <div className="flex flex-col gap-4 border-b bg-muted/40 px-4 py-4 @md/tutorials:px-6 @2xl/tutorials:flex-row @2xl/tutorials:items-center @2xl/tutorials:justify-between">
                <div className="flex min-w-0 items-start gap-4">
                  <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-base font-semibold text-primary-foreground">{n}</span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="sr-only">Playlist {n}</p>
                    <h2 className="text-lg leading-snug font-semibold break-words text-foreground">{t.title}</h2>
                    <p className="max-w-3xl text-sm text-muted-foreground">{t.sub}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3 pl-14 @2xl/tutorials:pl-0">
                  <span className="inline-flex h-8 w-fit shrink-0 items-center justify-center overflow-hidden rounded-full border border-transparent bg-muted px-3 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground">
                    {videos.length === 1 ? "1 vídeo" : `${videos.length} vídeos`}
                  </span>
                  <Link href={`/tutoriais/${videos[0].slug}`} aria-label={`Assistir playlist ${t.title}`} className={cn(buttonVariants({ variant: "outline" }), "h-8 gap-1.5 px-2.5")}>
                    <IconPlayerPlay />Assistir playlist
                  </Link>
                </div>
              </div>
              <ul className="grid grid-cols-1 gap-x-4 gap-y-6 p-4 @md/tutorials:p-6 @lg/tutorials:grid-cols-2 @3xl/tutorials:grid-cols-3 @6xl/tutorials:grid-cols-4">
                {videos.map((a) => (
                  <li key={a.slug} className="min-w-0">
                    <Link href={`/tutoriais/${a.slug}`} aria-describedby={`tutorial-${a.slug}-rating tutorial-${a.slug}-duration`} className="group flex h-full flex-col gap-2.5 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background">
                      <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg border bg-muted transition-colors group-hover:border-primary/60">
                        <t.icon className="size-10 text-primary/40" />
                        {lang === "en" && <PtOnlyBadge />}
                        <span id={`tutorial-${a.slug}-duration`} className="absolute right-2 bottom-2 rounded-md bg-foreground/85 px-1.5 py-0.5 text-xs font-semibold text-background tabular-nums">{duration(a) ?? "Em breve"}</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <h3 className="text-sm leading-snug font-semibold break-words text-foreground transition-colors group-hover:text-primary">{a.title}</h3>
                        <Suspense fallback={null}><CardRating ratings={ratings} slug={a.slug} /></Suspense>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
