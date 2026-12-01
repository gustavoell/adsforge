import type { Metadata } from "next";
import Link from "next/link";
import { IconPlayerPlay } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import { BuscaInicio } from "./ajuda-busca";
import { artigos, artigosDoTema, maisLidos, temas, type Tema } from "./conteudo";
import { azul, cinza, contagem, mono, NaoAchou, SeloVideo, titulo } from "./partes";

export const metadata: Metadata = { title: "Central de Ajuda" };

const atalhos = ["Fila em espera", "Criar app do Facebook", "Campanha de catálogo", "Token expirado", "Repetir falhas"];

const rotulo = cn("text-[11px] tracking-[0.16em]", mono, cinza);

function Cabecalho({ id, children }: { id: string; children: string }) {
  return <div className="mt-7 mb-3 flex items-baseline justify-between gap-3"><h2 id={id} className={rotulo}>{children}</h2></div>;
}

type Cartao = { id: string; titulo: string; icon: Tema["icon"]; alerta?: boolean; qtd: string; links: { href: string; titulo: string }[]; todos: string };

// o 8º cartão leva às aulas em vídeo (/tutoriais lista um vídeo por artigo, agrupados por tema)
const cartoes: Cartao[] = [
  ...temas.map((t) => {
    const lista = artigosDoTema(t.id);
    return { id: t.id, titulo: t.titulo, icon: t.icon, alerta: t.alerta, qtd: contagem(lista.length, "artigo", "artigos"), links: lista.slice(0, 3).map((a) => ({ href: `/ajuda/${a.slug}`, titulo: a.titulo })), todos: `/ajuda/tema/${t.id}` };
  }),
  { id: "aulas", titulo: "Aulas em vídeo", icon: IconPlayerPlay, qtd: contagem(artigos.length, "vídeo", "vídeos"), links: temas.slice(0, 3).map((t) => ({ href: `/tutoriais/${artigosDoTema(t.id)[0].slug}`, titulo: t.titulo })), todos: "/tutoriais" },
];

export default function AjudaPage() {
  return (
    <div className="flex flex-col">
      <section className="relative overflow-hidden rounded-[14px] border border-[rgba(163,204,238,0.12)] bg-[#0b0e1d] bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] [background-size:56px_56px] px-5 pt-7 pb-6 text-white sm:px-9 sm:pt-[34px] sm:pb-[30px]">
        <span className="pointer-events-none absolute top-[58px] right-9 hidden h-px w-60 bg-[#ea5153] opacity-75 shadow-[0_0_12px_2px_rgba(234,81,83,0.55)] md:block" />
        <span className="pointer-events-none absolute top-0 right-[276px] hidden h-[110px] w-px bg-[#ea5153] opacity-75 shadow-[0_0_12px_2px_rgba(234,81,83,0.55)] md:block" />
        <span className="pointer-events-none absolute right-0 bottom-[46px] hidden h-px w-[150px] bg-[#00a6e2] opacity-75 shadow-[0_0_12px_2px_rgba(0,166,226,0.55)] md:block" />
        <p className="relative font-mono text-[11px] font-medium tracking-[0.16em] text-[#8b94a7] uppercase">Central de Ajuda</p>
        <h2 className={cn("relative mt-3 text-[32px] leading-[1.08] sm:text-[40px]", titulo)}>
          Como podemos <span className="bg-brand bg-clip-text text-transparent">ajudar</span>?
        </h2>
        <BuscaInicio />
        <nav aria-label="Buscas frequentes" className="relative mt-3">
          <ul className="flex flex-wrap gap-2">
            {atalhos.map((a) => (
              <li key={a}>
                <Link href={`/ajuda/busca?q=${encodeURIComponent(a)}`} className="inline-flex rounded-full border border-[rgba(163,204,238,0.18)] bg-white/[0.02] px-3 py-1 text-[12.5px] text-[#bfc3cc] transition-colors hover:border-[#00a6e2]/50 hover:text-white">{a}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      <section aria-labelledby="ajuda-temas">
        <Cabecalho id="ajuda-temas">Temas</Cabecalho>
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {cartoes.map((c, i) => (
            <article key={c.id} aria-labelledby={`tema-${c.id}`} className="relative overflow-hidden rounded-[14px] border bg-card px-[18px] pt-[18px] pb-4 text-card-foreground">
              {i === 0 && <span className="bg-brand absolute inset-x-0 top-0 h-0.5" />}
              <div className="mb-3 flex items-center gap-3">
                <span className={cn("flex size-[34px] shrink-0 items-center justify-center rounded-[9px] border", c.alerta ? "border-[#ea5153]/40 bg-[#ea5153]/[0.08] text-[#ea5153]" : "border-[#00a6e2]/35 bg-[#00a6e2]/[0.08] text-[#00a6e2]")}>
                  <c.icon className="size-[18px]" />
                </span>
                <div className="min-w-0">
                  <h3 id={`tema-${c.id}`} className="text-[14.5px] font-bold break-words">{c.titulo}</h3>
                  <p className={cn("text-[10.5px] tracking-[0.12em]", mono, cinza)}>{c.qtd}</p>
                </div>
              </div>
              <ul className="flex flex-col gap-[7px]">
                {c.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="flex gap-[7px] text-[13px] text-muted-foreground transition-colors hover:text-foreground">
                      <span className={azul}>›</span><span className="min-w-0 break-words">{l.titulo}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={c.todos} className={cn("mt-3 inline-block text-[12.5px] font-semibold hover:underline", azul)}>Ver todos</Link>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="ajuda-mais-lidos">
        <Cabecalho id="ajuda-mais-lidos">Mais lidos</Cabecalho>
        <ol className="rounded-[14px] border bg-card text-card-foreground">
          {maisLidos.map((a, i) => (
            <li key={a.slug} className="border-t first:border-t-0">
              <Link href={`/ajuda/${a.slug}`} className="flex items-center justify-between gap-3 px-[18px] py-3 text-[13.5px] transition-colors hover:bg-muted/50">
                <span className="flex min-w-0 items-baseline gap-3">
                  <span className={cn("text-[11px]", mono, cinza)}>{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 break-words">{a.titulo}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {a.video && <SeloVideo />}
                  <span className={cn("max-w-[140px] text-right text-[10.5px] tracking-[0.08em] break-words", mono, cinza)}>{temas.find((t) => t.id === a.tema)!.titulo}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <NaoAchou />
    </div>
  );
}
