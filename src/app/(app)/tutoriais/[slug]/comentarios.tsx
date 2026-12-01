"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { IconInfoCircle, IconLoader2, IconMessageCircle, IconRefresh, IconTrash } from "@/components/icons/tabler";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apagarComentario, comentarTutorial, maisComentarios } from "../actions";
import { contador, dataComentario, juntarComentarios, MAX_COMENTARIO, validarComentario, type Comentario } from "../comentarios-logica";

const PROBLEMA = { curto: "Escreva pelo menos 2 caracteres.", longo: "O comentário pode ter no máximo 1.000 caracteres." };
const caixa = "flex flex-col items-center rounded-lg border border-dashed px-4 py-8 text-center";

// Comentários do vídeo (em português): publicar, listar os mais recentes primeiro e apagar os próprios
// `agora` vem do servidor (depois da leitura do banco): Date.now() no cliente quebra o prerender do cacheComponents
export function Comentarios({ slug, itens, total, mais: maisInicial, erro, agora }: { slug: string; itens: Comentario[]; total: number; mais: boolean; erro: boolean; agora: string }) {
  const id = useId();
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [problema, setProblema] = useState<"curto" | "longo" | null>(null);
  const [enviando, startEnvio] = useTransition();
  const [extras, setExtras] = useState<Comentario[]>([]);
  // antes de "Carregar mais", quem diz se há mais é o servidor (muda ao publicar/apagar)
  const [maisCarregado, setMais] = useState<boolean | null>(null);
  const mais = maisCarregado ?? maisInicial;
  const [carregando, startMais] = useTransition();
  const [apagar, setApagar] = useState<Comentario | null>(null);
  const [apagando, startApagar] = useTransition();

  const lista = juntarComentarios(itens, extras);
  const longo = texto.trim().length > MAX_COMENTARIO;
  const mostrar = longo ? "longo" : problema;

  const publicar = (e: FormEvent) => {
    e.preventDefault();
    const p = validarComentario(texto);
    setProblema(p);
    if (p) return;
    startEnvio(async () => {
      const r = await comentarTutorial(slug, texto);
      if (r.ok) { setTexto(""); toast.success("Comentário publicado"); }
      else toast.error("Não foi possível publicar o comentário. Tente de novo.");
    });
  };

  const carregarMais = () => startMais(async () => {
    const r = await maisComentarios(slug, lista[lista.length - 1].criado);
    if (!r.ok) { toast.error("Não foi possível carregar os comentários. Tente de novo."); return; }
    // guarda também a 1ª página atual: se ela andar depois de um comentário novo, o antigo 50º continua na lista
    setExtras((x) => juntarComentarios(juntarComentarios(itens, x), r.itens));
    setMais(r.mais);
  });

  const confirmarApagar = () => {
    const c = apagar;
    if (!c) return;
    startApagar(async () => {
      const r = await apagarComentario(c.id);
      if (r.ok) { setExtras((x) => x.filter((y) => y.id !== c.id)); setApagar(null); toast.success("Comentário apagado"); }
      else toast.error("Não foi possível apagar o comentário. Tente de novo.");
    });
  };

  return (
    <section aria-labelledby={`${id}-heading`} className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-6">
      <h3 id={`${id}-heading`} className="text-lg font-semibold text-foreground">
        Comentários{!erro && <> <span className="font-normal text-muted-foreground tabular-nums">({total})</span></>}
      </h3>
      <div role="note" className="relative grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border border-[#38bdf8]/20 bg-[#38bdf8]/10 px-4 py-3 text-sm text-[#38bdf8]">
        <IconInfoCircle className="size-4 translate-y-0.5" />
        {/* o AdsForge não tem chat: o atendimento é o painel Contato do topo */}
        <div className="col-start-2 grid justify-items-start gap-1 text-sm text-foreground [&_p]:leading-relaxed">Os comentários não são respondidos pela equipe AdsForge. Para falar com o suporte, use o Contato no topo.</div>
      </div>
      <form noValidate onSubmit={publicar} className="flex flex-col gap-2">
        <label htmlFor={`${id}-draft`} className="text-sm font-medium text-foreground">Deixe seu comentário</label>
        <textarea
          id={`${id}-draft`}
          rows={3}
          placeholder="O que você achou deste vídeo?"
          value={texto}
          onChange={(e) => { setTexto(e.target.value); if (problema === "curto") setProblema(null); }}
          aria-invalid={mostrar ? true : undefined}
          aria-describedby={cn(`${id}-hint ${id}-counter`, mostrar && `${id}-problem`)}
          className="flex field-sizing-content min-h-20 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base break-words whitespace-pre-wrap shadow-xs transition-[color,box-shadow] outline-none [overflow-wrap:anywhere] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40"
        />
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">Seu comentário aparece para quem assiste em português.</p>
          <p id={`${id}-counter`} className={cn("text-xs tabular-nums", longo ? "font-semibold text-destructive" : "text-muted-foreground")}>{contador(texto.trim().length)}/{contador(MAX_COMENTARIO)}</p>
        </div>
        {mostrar && <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">{PROBLEMA[mostrar]}</p>}
        <Button type="submit" disabled={enviando} aria-busy={enviando || undefined} className="h-8 self-end border-0 px-3 has-[>svg]:px-2.5">
          {enviando ? <><IconLoader2 className="animate-spin" />Publicando</> : "Publicar"}
        </Button>
      </form>
      {erro ? (
        <div className={cn(caixa, "gap-3")}>
          <IconMessageCircle className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Não foi possível carregar os comentários.</p>
          <button type="button" onClick={() => router.refresh()} className={cn(buttonVariants({ variant: "outline" }), "h-8 gap-1.5 px-2.5")}><IconRefresh />Tentar de novo</button>
        </div>
      ) : lista.length === 0 ? (
        <div className={cn(caixa, "gap-2")}>
          <IconMessageCircle className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Ainda não há comentários</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ol aria-label="Comentários do vídeo" className="flex flex-col">
            {lista.map((c) => {
              const data = dataComentario(c.criado, new Date(agora));
              return (
                <li key={c.id} className="flex flex-col gap-1.5 border-b py-4 first:pt-0 last:border-b-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold break-words text-foreground">{c.autor}</span>
                    <time dateTime={c.criado} className="text-xs text-muted-foreground">{data}</time>
                    {c.meu && (
                      <button type="button" onClick={() => setApagar(c)} aria-label={`Apagar seu comentário de ${data}`} className={cn(buttonVariants({ variant: "ghost" }), "ml-auto h-8 gap-1.5 px-2.5 text-muted-foreground hover:text-destructive")}>
                        <IconTrash />Apagar
                      </button>
                    )}
                  </div>
                  <p className="text-sm break-words whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">{c.texto}</p>
                </li>
              );
            })}
          </ol>
          {mais && (
            <button type="button" disabled={carregando} aria-busy={carregando || undefined} onClick={carregarMais} className={cn(buttonVariants({ variant: "outline" }), "h-8 gap-1.5 self-center px-2.5")}>
              {carregando ? <><IconLoader2 className="animate-spin" />Carregando</> : "Carregar mais"}
            </button>
          )}
        </div>
      )}
      <AlertDialog.Root open={!!apagar} onOpenChange={(o) => { if (!o && !apagando) setApagar(null); }}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex flex-col gap-2">
              <AlertDialog.Title className="text-lg leading-none font-semibold">Apagar este comentário?</AlertDialog.Title>
              <AlertDialog.Description className="text-sm text-muted-foreground">Ele deixa de aparecer para todos que assistem a este vídeo.</AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close disabled={apagando} render={<Button variant="outline" className="px-4" />}>Cancelar</AlertDialog.Close>
              <Button disabled={apagando} aria-busy={apagando || undefined} onClick={confirmarApagar} className="bg-destructive text-white hover:bg-destructive/90">
                {apagando && <IconLoader2 className="animate-spin" />}Apagar
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </section>
  );
}
