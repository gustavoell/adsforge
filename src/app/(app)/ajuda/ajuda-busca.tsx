"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ComponentProps, type FormEvent } from "react";
import { Select } from "@/components/app/select";
import { IconMessageCircle, IconSearch } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";

// como na referência: digitar não muda a tela; Enter com texto abre a página de resultados (entra no histórico), vazio não faz nada
function useBusca(inicial = "") {
  const router = useRouter();
  const [q, setQ] = useState(inicial);
  const buscar = (e: FormEvent) => {
    e.preventDefault();
    const t = q.trim();
    if (t) router.push(`/ajuda/busca?q=${encodeURIComponent(t)}`);
  };
  return { q, setQ, buscar };
}

const TEXTO_INICIO = "Buscar artigos por erro, recurso ou passo a passo";

export function BuscaInicio() {
  const { q, setQ, buscar } = useBusca();
  return (
    <form role="search" onSubmit={buscar} className="relative mt-5 max-w-[680px]">
      <IconSearch className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-[#00a6e2]" />
      <input
        value={q} onChange={(e) => setQ(e.target.value)} aria-label={TEXTO_INICIO} placeholder={TEXTO_INICIO}
        className="h-[50px] w-full rounded-[10px] border border-[#00a6e2]/45 bg-[rgba(163,204,238,0.06)] py-1 pr-3 pl-11 text-[15px] text-white shadow-[0_0_0_4px_rgba(0,166,226,0.08),0_0_30px_rgba(0,166,226,0.12)] outline-none transition-[color,box-shadow] placeholder:text-[#8b94a7] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </form>
  );
}

const TEXTO_COMPACTA = "Buscar artigos na Central de Ajuda";

// busca do topo das páginas de tema e de resultados
export function BuscaCompacta({ inicial = "" }: { inicial?: string }) {
  const { q, setQ, buscar } = useBusca(inicial);
  return (
    <form role="search" onSubmit={buscar} className="relative max-w-[680px]">
      <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#006f97] dark:text-[#00a6e2]" />
      <input
        value={q} onChange={(e) => setQ(e.target.value)} aria-label={TEXTO_COMPACTA} placeholder={TEXTO_COMPACTA}
        className="h-[42px] w-full min-w-0 rounded-lg border border-input bg-transparent py-1 pr-3 pl-10 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
      />
    </form>
  );
}

const termoDaUrl = (sp: URLSearchParams) => (sp.get("q") ?? "").trim();

// na página de resultados a busca e o título vêm com o termo da URL já na casca (antes da lista), e acompanham o Voltar
export function BuscaDaUrl() {
  const q = termoDaUrl(useSearchParams());
  return <BuscaCompacta key={q} inicial={q} />;
}

export function TituloBusca() {
  const q = termoDaUrl(useSearchParams());
  return <h2 className="font-[family-name:var(--font-help-center-title)] text-[26px] leading-tight font-extrabold tracking-[-0.03em] break-words">Resultados para &quot;{q}&quot;</h2>;
}

// abre o mesmo painel de atendimento do botão flutuante (help-bubble); repassa as props para poder ficar dentro da <Dica>
export function BotaoSuporte({ className, onClick, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button" {...props} onClick={(e) => { onClick?.(e); window.dispatchEvent(new Event("ajuda:abrir")); }}
      className={cn("bg-brand inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-3 text-sm font-medium whitespace-nowrap text-white outline-none transition-[color,box-shadow] hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50", className)}
    >
      <IconMessageCircle className="size-4" />Falar com o suporte
    </button>
  );
}

type ItemTema = { href: string; rotulo: string; n: number };

// lista lateral de temas de 1024px para cima; abaixo vira uma lista suspensa
export function Lateral({ itens, ativo = "" }: { itens: ItemTema[]; ativo?: string }) {
  const router = useRouter();
  return (
    <div className="min-w-0 lg:self-start">
      <Select value={ativo} onChange={(e) => router.push(e.target.value)} aria-label="Escolher tema" className="h-[42px] w-full rounded-lg border border-input bg-transparent px-3 text-sm dark:bg-input/30 lg:hidden">
        {!ativo && <option value="" className="text-muted-foreground">Escolher tema</option>}
        {itens.map((o) => <option key={o.href} value={o.href}>{o.rotulo}</option>)}
      </Select>
      <nav aria-label="Temas" className="hidden rounded-[14px] border bg-card p-2 text-card-foreground lg:block">
        <ul className="flex flex-col gap-0.5">
          {itens.map((it) => (
            <li key={it.href}>
              <Link
                href={it.href} aria-current={it.href === ativo ? "page" : undefined}
                className={cn("flex items-center justify-between gap-3 rounded-lg px-[11px] py-2 text-[13px] transition-colors", it.href === ativo ? "bg-[#00a6e2]/10 font-semibold text-foreground shadow-[inset_2px_0_0_#00a6e2]" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}
              >
                <span className="min-w-0 break-words">{it.rotulo}</span>
                <span className="font-mono text-[11px] font-medium text-[#646b7d] tabular-nums dark:text-[#8b94a7]">{it.n}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export function LateralDaUrl({ itens }: { itens: ItemTema[] }) {
  const p = usePathname();
  return <Lateral itens={itens} ativo={itens.some((i) => i.href === p) ? p : ""} />;
}
