import type { Metadata } from "next";
import { Suspense } from "react";
import { IconMoodEmpty } from "@/components/icons/tabler-help";
import { cn } from "@/lib/utils";
import { CompactSearch } from "../../help-search";
import { topicArticles, topics } from "../../content";
import { gray, countLabel, TopicsSideNav, ArticleRow, mono, NotFoundPrompt, Pulse, titleFont, Breadcrumbs, EmptyPanel } from "../../parts";

export const metadata: Metadata = { title: "Central de Ajuda" };

export function generateStaticParams() {
  return topics.map((t) => ({ slug: t.id }));
}

type P = { params: Promise<{ slug: string }> };

// partialPrefetching: search and sidebar stay in the shell; the column reads params inside Suspense and shows the reference skeleton while loading
export default function TopicPage({ params }: P) {
  return (
    <div className="flex flex-col gap-5">
      <CompactSearch />
      <div className="grid gap-5 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-[26px]">
        <TopicsSideNav />
        <div className="flex min-w-0 flex-col gap-6">
          <Suspense fallback={<div className="flex flex-col gap-5"><Pulse className="h-3 w-48" /><Pulse className="h-9 w-72" /><Pulse className="h-[180px] rounded-[14px]" /><Pulse className="h-[140px] rounded-[14px]" /></div>}>
            <TopicColumn params={params} />
          </Suspense>
          <NotFoundPrompt />
        </div>
      </div>
    </div>
  );
}

async function TopicColumn({ params }: P) {
  const { slug } = await params;
  const topic = topics.find((t) => t.id === slug);
  if (!topic) return <EmptyPanel icon={IconMoodEmpty} title="Tema não encontrado" />;
  const list = topicArticles(topic.id);
  // AdsForge does not split topics into sections: the topic's articles sit in a single section named after the topic
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Breadcrumbs items={[{ label: "Central de Ajuda", href: "/ajuda" }, { label: topic.title }]} />
        <h2 className={cn("text-[30px] leading-tight break-words", titleFont)}>{topic.title}</h2>
      </div>
      <section id={topic.id} aria-labelledby={`secao-${topic.id}`} className="scroll-mt-24 overflow-hidden rounded-[14px] border bg-card text-card-foreground">
        <div className="flex items-baseline justify-between gap-3 px-5 pt-4 pb-3">
          <h3 id={`secao-${topic.id}`} className="text-base font-bold break-words">{topic.title}</h3>
          <p className={cn("shrink-0 text-[10.5px] tracking-[0.12em]", mono, gray)}>{countLabel(list.length, "artigo", "artigos")}</p>
        </div>
        <ul>{list.map((a) => <ArticleRow key={a.slug} a={a} />)}</ul>
      </section>
    </div>
  );
}
