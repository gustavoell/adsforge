import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { IconSearch } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import { CompactSearch, SearchFromUrl, SearchTitle } from "../help-search";
import { searchArticles, topics, excerpt } from "../content";
import { gray, mono, NotFoundPrompt, Pulse, VideoBadge, Breadcrumbs, EmptyPanel } from "../parts";

export const metadata: Metadata = { title: "Central de Ajuda" };

type SP = { searchParams: Promise<{ q?: string | string[] }> };
const readTerm = async (searchParams: SP["searchParams"]) => { const { q } = await searchParams; return (Array.isArray(q) ? q[0] : q ?? "").trim(); };

// partialPrefetching: the search box and the title read the term in the browser (immediate shell); the count and the list read searchParams inside Suspense
export default function SearchPage({ searchParams }: SP) {
  return (
    <div className="flex max-w-[860px] flex-col gap-5">
      <Suspense fallback={<CompactSearch />}><SearchFromUrl /></Suspense>
      <div className="flex flex-col gap-2">
        <Breadcrumbs items={[{ label: "Central de Ajuda", href: "/ajuda" }, { label: "Resultados da busca" }]} />
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <Suspense fallback={null}><SearchTitle /></Suspense>
          <Suspense fallback={null}><ResultCount searchParams={searchParams} /></Suspense>
        </div>
      </div>
      <Suspense fallback={<div role="status" aria-label="Resultados da busca" className="flex flex-col gap-3">{[0, 1, 2, 3, 4].map((i) => <Pulse key={i} className="h-28 rounded-[14px]" />)}</div>}>
        <Results searchParams={searchParams} />
      </Suspense>
      <NotFoundPrompt />
    </div>
  );
}

async function ResultCount({ searchParams }: SP) {
  const n = searchArticles(await readTerm(searchParams)).length;
  return <p className={cn("text-[11px] tracking-[0.16em]", mono, gray)}>{n === 0 ? "nenhum resultado" : n >= 10 ? "10+ resultados" : n === 1 ? "1 resultado" : `${n} resultados`}</p>;
}

async function Results({ searchParams }: SP) {
  const q = await readTerm(searchParams);
  const matches = searchArticles(q);
  if (matches.length === 0) return <EmptyPanel icon={IconSearch} title="Nenhum resultado encontrado" />;
  return (
    <ul className="flex flex-col gap-3">
      {matches.map((a) => {
        const t = excerpt(a, q);
        return (
          <li key={a.slug}>
            <Link href={`/ajuda/${a.slug}`} className="group flex flex-col gap-1.5 rounded-[14px] border bg-card px-5 py-4 text-card-foreground transition-colors hover:border-info/50">
              <span className="flex items-center justify-between gap-3">
                <span className={cn("text-[10.5px] tracking-[0.16em]", mono, gray)}>{topics.find((x) => x.id === a.topic)!.title}</span>
                {a.video && <VideoBadge />}
              </span>
              <span className="text-[15px] leading-snug font-semibold group-hover:text-info">{a.title}</span>
              <span className={cn("text-[13px]", gray)}>{a.summary}</span>
              {t && <span className={cn("mt-1 border-l-2 border-info/40 pl-3 text-[12.5px]", gray)}>{t}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
