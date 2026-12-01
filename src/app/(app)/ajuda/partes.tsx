import Link from "next/link";
import { Fragment, Suspense, type ComponentType } from "react";
import { buttonVariants } from "@/components/ui/button";
import { IconArrowLeft } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import { BotaoSuporte, Lateral, LateralDaUrl } from "./ajuda-busca";
import { artigos, artigosDoTema, temas, type Artigo } from "./conteudo";

// peças comuns do início, do tema, da busca e do artigo da Central, com as medidas da referência

export const mono = "font-mono font-medium uppercase";
export const cinza = "text-[#646b7d] dark:text-[#8b94a7]";
export const azul = "text-[#006f97] dark:text-[#00a6e2]";
export const titulo = "font-[family-name:var(--font-help-center-title)] font-extrabold tracking-[-0.03em]";

export const contagem = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// sem href, o item é a página atual
export function Trilha({ itens }: { itens: { rotulo: string; href?: string }[] }) {
  return (
    <nav aria-label="Caminho">
      <ol className={cn("flex flex-wrap items-center gap-1.5 break-words text-[11px] tracking-[0.06em]", mono, cinza)}>
        {itens.map((it, i) => (
          <Fragment key={it.rotulo}>
            {i > 0 && <li role="presentation" aria-hidden="true">/</li>}
            <li className="inline-flex items-center gap-1.5">
              {it.href ? (
                <Link href={it.href} className="transition-colors hover:text-foreground">{it.rotulo}</Link>
              ) : (
                <span role="link" aria-disabled="true" aria-current="page" className={cn("font-semibold break-words", azul)}>{it.rotulo}</span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

export function SeloVideo({ className }: { className?: string }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full border border-[#00a6e2]/35 px-2 py-0.5 text-[10px] tracking-[0.1em]", mono, azul, className)}>Vídeo</span>;
}

// linha de artigo da página de tema e dos relacionados
export function LinhaArtigo({ a }: { a: Artigo }) {
  return (
    <li className="border-t">
      <Link href={`/ajuda/${a.slug}`} className="group flex items-start gap-3 px-5 py-3 transition-colors hover:bg-muted/50">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold break-words group-hover:text-[#006f97] dark:group-hover:text-[#00a6e2]">{a.titulo}</span>
          <span className={cn("mt-0.5 block text-[12.5px] break-words", cinza)}>{a.resumo}</span>
        </span>
        {a.video && <SeloVideo className="mt-0.5" />}
      </Link>
    </li>
  );
}

export function Vazio({ icone: Icone, titulo: t }: { icone: ComponentType<{ className?: string }>; titulo: string }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[14px] border bg-card px-5 py-14 text-center text-card-foreground">
      <span className="flex size-14 items-center justify-center rounded-[16px] bg-muted text-muted-foreground"><Icone className="size-7" /></span>
      <h2 className="text-lg font-semibold">{t}</h2>
      <Link href="/ajuda" className={cn(buttonVariants({ variant: "outline" }), "gap-2")}><IconArrowLeft className="size-4" />Voltar à Central de Ajuda</Link>
    </div>
  );
}

export function NaoAchou() {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border bg-card px-5 py-4 text-card-foreground">
      <p className="text-[15px] font-bold">Não achou o que procurava?</p>
      <BotaoSuporte />
    </div>
  );
}

export function Pulso({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-accent", className)} />;
}

// lateral da página de tema; o item ativo vem do endereço no navegador, para o tema novo já aparecer marcado enquanto a coluna carrega
export function LateralTemas() {
  const itens = [
    ...temas.map((t) => ({ href: `/ajuda/tema/${t.id}`, rotulo: t.titulo, n: artigosDoTema(t.id).length })),
    { href: "/tutoriais", rotulo: "Aulas em vídeo", n: artigos.length },
  ];
  return <Suspense fallback={<Lateral itens={itens} />}><LateralDaUrl itens={itens} /></Suspense>;
}
