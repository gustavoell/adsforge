import Link from "next/link";
import { Fragment, Suspense, type ComponentType } from "react";
import { buttonVariants } from "@/components/ui/button";
import { IconArrowLeft } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import { SupportButton, SideNav, SideNavFromUrl } from "./help-search";
import { articles, topicArticles, topics, type Article } from "./content";

// shared pieces of the Help Center home, topic, search and article pages, with the reference measurements

export const mono = "font-mono font-medium uppercase";
export const gray = "text-subtle-foreground";
export const blue = "text-info";
export const titleFont = "font-[family-name:var(--font-help-center-title)] font-extrabold tracking-[-0.03em]";

export const countLabel = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// without href, the item is the current page
export function Breadcrumbs({ items: items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Caminho">
      <ol className={cn("flex flex-wrap items-center gap-1.5 break-words text-[11px] tracking-[0.06em]", mono, gray)}>
        {items.map((it, i) => (
          <Fragment key={it.label}>
            {i > 0 && <li role="presentation" aria-hidden="true">/</li>}
            <li className="inline-flex items-center gap-1.5">
              {it.href ? (
                <Link href={it.href} className="transition-colors hover:text-foreground">{it.label}</Link>
              ) : (
                <span role="link" aria-disabled="true" aria-current="page" className={cn("font-semibold break-words", blue)}>{it.label}</span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

export function VideoBadge({ className }: { className?: string }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full border border-info/35 px-2 py-0.5 text-[10px] tracking-[0.1em]", mono, blue, className)}>Vídeo</span>;
}

// article row of the topic page and of the related list
export function ArticleRow({ a }: { a: Article }) {
  return (
    <li className="border-t">
      <Link href={`/ajuda/${a.slug}`} className="group flex items-start gap-3 px-5 py-3 transition-colors hover:bg-muted/50">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold break-words group-hover:text-info">{a.title}</span>
          <span className={cn("mt-0.5 block text-[12.5px] break-words", gray)}>{a.summary}</span>
        </span>
        {a.video && <VideoBadge className="mt-0.5" />}
      </Link>
    </li>
  );
}

export function EmptyPanel({ icon: Icon, title: t }: { icon: ComponentType<{ className?: string }>; title: string }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[14px] border bg-card px-5 py-14 text-center text-card-foreground">
      <span className="flex size-14 items-center justify-center rounded-[16px] bg-muted text-muted-foreground"><Icon className="size-7" /></span>
      <h2 className="text-lg font-semibold">{t}</h2>
      <Link href="/ajuda" className={cn(buttonVariants({ variant: "outline" }), "gap-2")}><IconArrowLeft className="size-4" />Voltar à Central de Ajuda</Link>
    </div>
  );
}

export function NotFoundPrompt() {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border bg-card px-5 py-4 text-card-foreground">
      <p className="text-[15px] font-bold">Não achou o que procurava?</p>
      <SupportButton />
    </div>
  );
}

export function Pulse({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-accent", className)} />;
}

// topic page sidebar; the active item comes from the browser URL, so the new topic already shows as selected while the column loads
export function TopicsSideNav() {
  const items = [
    ...topics.map((t) => ({ href: `/ajuda/tema/${t.id}`, label: t.title, n: topicArticles(t.id).length })),
    { href: "/tutoriais", label: "Aulas em vídeo", n: articles.length },
  ];
  return <Suspense fallback={<SideNav items={items} />}><SideNavFromUrl items={items} /></Suspense>;
}
