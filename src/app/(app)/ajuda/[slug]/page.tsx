import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Tip } from "@/components/tip";
import { IconPlayerPlay } from "@/components/icons/tabler";
import { IconMoodEmpty } from "@/components/icons/tabler-help";
import { cn } from "@/lib/utils";
import { SupportButton } from "../help-search";
import { articles, topicArticles, readingMinutes, norm, topics } from "../content";
import { blue, gray, ArticleRow, mono, Pulse, titleFont, Breadcrumbs, EmptyPanel } from "../parts";
import { Feedback } from "./feedback";
import { TableOfContents } from "./table-of-contents";

export const metadata: Metadata = { title: "Central de Ajuda" };

export function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug }));
}

type P = { params: Promise<{ slug: string }> };

// reference skeleton while the article loads
const skeleton = (
  <div className="flex flex-col gap-4">
    <Pulse className="h-3 w-64" />
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-8">
      <div className="flex flex-col gap-4 rounded-[14px] border px-5 py-6 sm:px-10 sm:pt-8">
        {["h-9 w-3/4", "h-4 w-2/3", "h-3 w-48", "mt-4 h-4 w-full", "h-4 w-full", "h-4 w-5/6"].map((c) => <Pulse key={c} className={c} />)}
      </div>
      <div className="hidden flex-col gap-3 lg:flex"><Pulse className="h-[120px] rounded-[14px]" /><Pulse className="h-[110px] rounded-[14px]" /></div>
    </div>
  </div>
);

// partialPrefetching: params is read inside Suspense so navigation shows the shell immediately ("encountered URL data" warning)
export default function ArticlePage({ params }: P) {
  return <Suspense fallback={skeleton}><ArticleContent params={params} /></Suspense>;
}

const anchorId = (t: string) => norm(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function ArticleContent({ params }: P) {
  const { slug } = await params;
  const article = articles.find((a) => a.slug === slug);
  if (!article) return <EmptyPanel icon={IconMoodEmpty} title="Artigo não encontrado" />;
  const topic = topics.find((t) => t.id === article.topic)!;
  const related = topicArticles(topic.id).filter((a) => a.slug !== slug);

  // groups consecutive "- " lines into a list; "## " becomes a subheading with an anchor
  const blocks: ({ p: string } | { ul: string[] } | { h: string; id: string })[] = [];
  for (const l of article.body) {
    if (l.startsWith("- ")) {
      const last = blocks[blocks.length - 1];
      if (last && "ul" in last) last.ul.push(l.slice(2));
      else blocks.push({ ul: [l.slice(2)] });
    } else if (l.startsWith("## ")) blocks.push({ h: l.slice(3), id: anchorId(l.slice(3)) });
    else blocks.push({ p: l });
  }
  const subheadings = blocks.filter((b) => "h" in b);

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ label: "Central de Ajuda", href: "/ajuda" }, { label: topic.title, href: `/ajuda/tema/${topic.id}` }]} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-8">
        <article className="min-w-0 rounded-[14px] border bg-card px-5 py-6 text-card-foreground sm:px-10 sm:pt-8 sm:pb-9">
          <h2 className={cn("text-[30px] leading-[1.15] break-words", titleFont)}>{article.title}</h2>
          <p className="mt-2.5 text-base break-words text-muted-foreground">{article.summary}</p>
          <div className={cn("mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] tracking-[0.08em]", mono, gray)}>
            <span>Atualizado em {article.updatedAt.split("-").reverse().join("/")}</span>
            <span>{readingMinutes(article)} min de leitura</span>
          </div>
          {article.video && (
            <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-muted-foreground">
              <IconPlayerPlay className="size-4" />Prefere ver em vídeo?
              <Link href={`/tutoriais/${article.slug}`} className={cn("font-semibold hover:underline", blue)}>Assistir em Tutoriais</Link>
            </p>
          )}
          <div className="mt-6 text-[14.5px] text-muted-foreground [&_strong]:font-bold [&_strong]:text-foreground">
            {blocks.map((b, i) =>
              "h" in b ? <h2 key={i} id={b.id} className={cn("mt-7 mb-3 scroll-mt-24 text-[19px] text-foreground first:mt-0", titleFont, "tracking-[-0.02em]")}>{b.h}</h2>
              : "p" in b ? <p key={i} className="mb-3 leading-relaxed">{b.p}</p>
              : <ul key={i} className="mb-4 ml-6 list-disc space-y-1">{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>,
            )}
          </div>
          <Feedback key={article.slug} slug={article.slug} />
          {related.length > 0 && (
            <section aria-labelledby="ajuda-relacionados" className="mt-5">
              <h3 id="ajuda-relacionados" className={cn("mb-1.5 text-[11px] tracking-[0.16em]", mono, gray)}>Relacionados</h3>
              <ul className="-mx-5">{related.map((a) => <ArticleRow key={a.slug} a={a} />)}</ul>
            </section>
          )}
        </article>
        <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-18 lg:self-start">
          {subheadings.length > 0 && <TableOfContents items={subheadings.map((b) => ({ id: b.id, label: b.h }))} />}
          <div className="flex flex-col gap-3 rounded-[14px] border bg-card p-[18px] text-card-foreground">
            <p className="text-sm font-bold">Ainda com dúvida?</p>
            {/* AdsForge has no chat that receives the article name: the tip only says what happens */}
            <Tip text="Abre o painel de atendimento."><SupportButton className="w-full" /></Tip>
          </div>
        </aside>
      </div>
    </div>
  );
}
