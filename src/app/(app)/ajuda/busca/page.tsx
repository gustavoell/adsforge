import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { IconSearch } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import { BuscaCompacta, BuscaDaUrl, TituloBusca } from "../ajuda-busca";
import { buscar, temas, trecho } from "../conteudo";
import { cinza, mono, NaoAchou, Pulso, SeloVideo, Trilha, Vazio } from "../partes";

export const metadata: Metadata = { title: "Central de Ajuda" };

type SP = { searchParams: Promise<{ q?: string | string[] }> };
const termo = async (searchParams: SP["searchParams"]) => { const { q } = await searchParams; return (Array.isArray(q) ? q[0] : q ?? "").trim(); };

// partialPrefetching: a busca e o título leem o termo no navegador (casca na hora); a contagem e a lista leem o searchParams dentro do Suspense
export default function BuscaPage({ searchParams }: SP) {
  return (
    <div className="flex max-w-[860px] flex-col gap-5">
      <Suspense fallback={<BuscaCompacta />}><BuscaDaUrl /></Suspense>
      <div className="flex flex-col gap-2">
        <Trilha itens={[{ rotulo: "Central de Ajuda", href: "/ajuda" }, { rotulo: "Resultados da busca" }]} />
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <Suspense fallback={null}><TituloBusca /></Suspense>
          <Suspense fallback={null}><Contagem searchParams={searchParams} /></Suspense>
        </div>
      </div>
      <Suspense fallback={<div role="status" aria-label="Resultados da busca" className="flex flex-col gap-3">{[0, 1, 2, 3, 4].map((i) => <Pulso key={i} className="h-28 rounded-[14px]" />)}</div>}>
        <Resultados searchParams={searchParams} />
      </Suspense>
      <NaoAchou />
    </div>
  );
}

async function Contagem({ searchParams }: SP) {
  const n = buscar(await termo(searchParams)).length;
  return <p className={cn("text-[11px] tracking-[0.16em]", mono, cinza)}>{n === 0 ? "nenhum resultado" : n >= 10 ? "10+ resultados" : n === 1 ? "1 resultado" : `${n} resultados`}</p>;
}

async function Resultados({ searchParams }: SP) {
  const q = await termo(searchParams);
  const achados = buscar(q);
  if (achados.length === 0) return <Vazio icone={IconSearch} titulo="Nenhum resultado encontrado" />;
  return (
    <ul className="flex flex-col gap-3">
      {achados.map((a) => {
        const t = trecho(a, q);
        return (
          <li key={a.slug}>
            <Link href={`/ajuda/${a.slug}`} className="group flex flex-col gap-1.5 rounded-[14px] border bg-card px-5 py-4 text-card-foreground transition-colors hover:border-[#00a6e2]/50">
              <span className="flex items-center justify-between gap-3">
                <span className={cn("text-[10.5px] tracking-[0.16em]", mono, cinza)}>{temas.find((x) => x.id === a.tema)!.titulo}</span>
                {a.video && <SeloVideo />}
              </span>
              <span className="text-[15px] leading-snug font-semibold group-hover:text-[#006f97] dark:group-hover:text-[#00a6e2]">{a.titulo}</span>
              <span className={cn("text-[13px]", cinza)}>{a.resumo}</span>
              {t && <span className={cn("mt-1 border-l-2 border-[#00a6e2]/40 pl-3 text-[12.5px]", cinza)}>{t}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
