"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { IconInfoCircle, IconLoader2, IconMessageCircle, IconRefresh, IconTrash } from "@/components/icons/tabler";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { deleteComment, commentOnTutorial, loadMoreComments } from "../actions";
import { formatCount, commentDate, mergeComments, MAX_COMMENT_LENGTH, validateComment, type TutorialComment } from "../comments-logic";

const PROBLEM_MESSAGES = { curto: "Escreva pelo menos 2 caracteres.", longo: "O comentário pode ter no máximo 1.000 caracteres." };
const boxClass = "flex flex-col items-center rounded-lg border border-dashed px-4 py-8 text-center";

// Video comments (in Portuguese): post, list newest first and delete one's own
// `agora` comes from the server (after the database read): Date.now() on the client breaks the cacheComponents prerender
export function Comments({ slug, items: items, total, hasMore: initialHasMore, error: error, now: now }: { slug: string; items: TutorialComment[]; total: number; hasMore: boolean; error: boolean; now: string }) {
  const id = useId();
  const router = useRouter();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<"curto" | "longo" | null>(null);
  const [posting, startPost] = useTransition();
  const [extras, setExtras] = useState<TutorialComment[]>([]);
  // before "Carregar mais", the server says whether there is more (changes on post/delete)
  const [loadedHasMore, setLoadedHasMore] = useState<boolean | null>(null);
  const hasMoreNow = loadedHasMore ?? initialHasMore;
  const [loadingMore, startLoadMore] = useTransition();
  const [toDelete, setToDelete] = useState<TutorialComment | null>(null);
  const [deleting, startDelete] = useTransition();

  const list = mergeComments(items, extras);
  const tooLong = text.trim().length > MAX_COMMENT_LENGTH;
  const shownProblem = tooLong ? "longo" : problem;

  const post = (e: FormEvent) => {
    e.preventDefault();
    const p = validateComment(text);
    setProblem(p);
    if (p) return;
    startPost(async () => {
      const r = await commentOnTutorial(slug, text);
      if (r.ok) { setText(""); toast.success("Comentário publicado"); }
      else toast.error("Não foi possível publicar o comentário. Tente de novo.");
    });
  };

  const loadMore = () => startLoadMore(async () => {
    const r = await loadMoreComments(slug, list[list.length - 1].createdAt);
    if (!r.ok) { toast.error("Não foi possível carregar os comentários. Tente de novo."); return; }
    // also keeps the current 1st page: if it shifts after a new comment, the old 50th stays in the list
    setExtras((x) => mergeComments(mergeComments(items, x), r.items));
    setLoadedHasMore(r.hasMore);
  });

  const confirmDelete = () => {
    const c = toDelete;
    if (!c) return;
    startDelete(async () => {
      const r = await deleteComment(c.id);
      if (r.ok) { setExtras((x) => x.filter((y) => y.id !== c.id)); setToDelete(null); toast.success("Comentário apagado"); }
      else toast.error("Não foi possível apagar o comentário. Tente de novo.");
    });
  };

  return (
    <section aria-labelledby={`${id}-heading`} className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-6">
      <h3 id={`${id}-heading`} className="text-lg font-semibold text-foreground">
        Comentários{!error && <> <span className="font-normal text-muted-foreground tabular-nums">({total})</span></>}
      </h3>
      <div role="note" className="relative grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border border-info/20 bg-info/10 px-4 py-3 text-sm text-info">
        <IconInfoCircle className="size-4 translate-y-0.5" />
        {/* AdsForge has no chat: support is the Contato panel at the top */}
        <div className="col-start-2 grid justify-items-start gap-1 text-sm text-foreground [&_p]:leading-relaxed">Os comentários não são respondidos pela equipe AdsForge. Para falar com o suporte, use o Contato no topo.</div>
      </div>
      <form noValidate onSubmit={post} className="flex flex-col gap-2">
        <label htmlFor={`${id}-draft`} className="text-sm font-medium text-foreground">Deixe seu comentário</label>
        <textarea
          id={`${id}-draft`}
          rows={3}
          placeholder="O que você achou deste vídeo?"
          value={text}
          onChange={(e) => { setText(e.target.value); if (problem === "curto") setProblem(null); }}
          aria-invalid={shownProblem ? true : undefined}
          aria-describedby={cn(`${id}-hint ${id}-counter`, shownProblem && `${id}-problem`)}
          className="flex field-sizing-content min-h-20 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base break-words whitespace-pre-wrap shadow-xs transition-[color,box-shadow] outline-none [overflow-wrap:anywhere] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40"
        />
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">Seu comentário aparece para quem assiste em português.</p>
          <p id={`${id}-counter`} className={cn("text-xs tabular-nums", tooLong ? "font-semibold text-destructive" : "text-muted-foreground")}>{formatCount(text.trim().length)}/{formatCount(MAX_COMMENT_LENGTH)}</p>
        </div>
        {shownProblem && <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">{PROBLEM_MESSAGES[shownProblem]}</p>}
        <Button type="submit" disabled={posting} aria-busy={posting || undefined} className="h-8 self-end border-0 px-3 has-[>svg]:px-2.5">
          {posting ? <><IconLoader2 className="animate-spin" />Publicando</> : "Publicar"}
        </Button>
      </form>
      {error ? (
        <div className={cn(boxClass, "gap-3")}>
          <IconMessageCircle className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Não foi possível carregar os comentários.</p>
          <button type="button" onClick={() => router.refresh()} className={cn(buttonVariants({ variant: "outline" }), "h-8 gap-1.5 px-2.5")}><IconRefresh />Tentar de novo</button>
        </div>
      ) : list.length === 0 ? (
        <div className={cn(boxClass, "gap-2")}>
          <IconMessageCircle className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Ainda não há comentários</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ol aria-label="Comentários do vídeo" className="flex flex-col">
            {list.map((c) => {
              const dateLabel = commentDate(c.createdAt, new Date(now));
              return (
                <li key={c.id} className="flex flex-col gap-1.5 border-b py-4 first:pt-0 last:border-b-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold break-words text-foreground">{c.author}</span>
                    <time dateTime={c.createdAt} className="text-xs text-muted-foreground">{dateLabel}</time>
                    {c.mine && (
                      <button type="button" onClick={() => setToDelete(c)} aria-label={`Apagar seu comentário de ${dateLabel}`} className={cn(buttonVariants({ variant: "ghost" }), "ml-auto h-8 gap-1.5 px-2.5 text-muted-foreground hover:text-destructive")}>
                        <IconTrash />Apagar
                      </button>
                    )}
                  </div>
                  <p className="text-sm break-words whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">{c.text}</p>
                </li>
              );
            })}
          </ol>
          {hasMoreNow && (
            <button type="button" disabled={loadingMore} aria-busy={loadingMore || undefined} onClick={loadMore} className={cn(buttonVariants({ variant: "outline" }), "h-8 gap-1.5 self-center px-2.5")}>
              {loadingMore ? <><IconLoader2 className="animate-spin" />Carregando</> : "Carregar mais"}
            </button>
          )}
        </div>
      )}
      <AlertDialog.Root open={!!toDelete} onOpenChange={(o) => { if (!o && !deleting) setToDelete(null); }}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex flex-col gap-2">
              <AlertDialog.Title className="text-lg leading-none font-semibold">Apagar este comentário?</AlertDialog.Title>
              <AlertDialog.Description className="text-sm text-muted-foreground">Ele deixa de aparecer para todos que assistem a este vídeo.</AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close disabled={deleting} render={<Button variant="outline" className="px-4" />}>Cancelar</AlertDialog.Close>
              <Button disabled={deleting} aria-busy={deleting || undefined} onClick={confirmDelete} className="bg-destructive text-white hover:bg-destructive/90">
                {deleting && <IconLoader2 className="animate-spin" />}Apagar
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </section>
  );
}
