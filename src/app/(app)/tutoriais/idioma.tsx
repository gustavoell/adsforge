"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Dica } from "@/components/dica";
import { IconInfoCircle } from "@/components/icons/tabler";
import { INDISPONIVEL, SeloIndisponivel } from "@/components/indisponivel";
import { cn } from "@/lib/utils";

export type Lang = "pt" | "en";

// a escolha fica salva no navegador e vale na lista e no vídeo, como na referência (sobrevive ao recarregar)
const CHAVE = "adsforge:tutoriais-idioma";
const ouvintes = new Set<() => void>();
const ler = (): Lang => (localStorage.getItem(CHAVE) === "en" ? "en" : "pt");
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

export function useIdioma(): [Lang, (l: Lang) => void] {
  const lang = useSyncExternalStore(assinar, ler, () => "pt" as Lang);
  return [lang, (l) => { localStorage.setItem(CHAVE, l); ouvintes.forEach((f) => f()); }];
}

const Br = () => (
  <svg viewBox="0 0 20 14" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" className="inline-block h-3 w-[1.1rem] shrink-0 overflow-hidden rounded-[2px] align-middle" aria-hidden>
    <rect width="20" height="14" fill="#009c3b" /><polygon points="10,1.5 18.5,7 10,12.5 1.5,7" fill="#ffdf00" /><circle cx="10" cy="7" r="3" fill="#002776" />
  </svg>
);
const Us = () => (
  <svg viewBox="0 0 19 10" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" className="inline-block h-3 w-[1.1rem] shrink-0 overflow-hidden rounded-[2px] align-middle" aria-hidden>
    <rect width="19" height="10" fill="#ffffff" />
    <g fill="#b22234">{[0, 1.54, 3.08, 4.62, 6.15, 7.69, 9.23].map((y) => <rect key={y} y={y} width="19" height="0.77" />)}</g>
    <rect width="7.6" height="5.38" fill="#3c3b6e" />
  </svg>
);

const botao = "inline-flex h-full min-w-[3.25rem] items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const ativo = "cursor-pointer bg-background text-foreground shadow-xs";
const inativo = "cursor-pointer text-muted-foreground hover:text-foreground";

// alternador PT/EN da lista (h-9); o AdsForge ainda não tem vídeos em inglês, então EN só marca cada vídeo com o selo "PT"
export function Idioma({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div role="group" aria-label="Idioma dos tutoriais" className="inline-flex h-9 shrink-0 items-stretch gap-0.5 self-start rounded-lg border bg-muted p-0.5 @md/tutorials:self-auto">
      <button type="button" aria-pressed={lang === "pt"} aria-label="Português (PT)" onClick={() => onChange("pt")} className={cn(botao, lang === "pt" ? ativo : inativo)}><Br /><span>PT</span></button>
      <button type="button" aria-pressed={lang === "en"} aria-label="Inglês (EN)" onClick={() => onChange("en")} className={cn(botao, lang === "en" ? ativo : inativo)}><Us /><span>EN</span></button>
    </div>
  );
}

export const SeloSoPt = () => (
  <span className="absolute top-2 left-2 inline-flex w-fit shrink-0 items-center justify-center overflow-hidden rounded-full border border-transparent bg-muted px-2 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground shadow-xs">
    <span aria-hidden>PT</span><span className="sr-only">Disponível só em português</span>
  </span>
);

// ações do vídeo com o alternador h-8: todos os vídeos são só em português, então PT fica marcado e EN indisponível (só visual, sem efeito); com EN escolhido na lista, avisa abaixo.
// clicar em PT aqui não muda a preferência, igual à referência (o aviso continua)
export function AcoesVideo({ children }: { children: ReactNode }) {
  const [lang] = useIdioma();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Idioma dos tutoriais" className="inline-flex h-8 shrink-0 items-stretch gap-0.5 self-start rounded-lg border bg-muted p-0.5">
          <button type="button" aria-pressed aria-label="Português (PT)" className={cn(botao, ativo)}><Br /><span>PT</span></button>
          <Dica text={`${INDISPONIVEL} — este vídeo ainda não tem versão em inglês`}>
            <button type="button" aria-pressed={false} aria-disabled aria-label="Inglês (EN)" title={INDISPONIVEL} className={cn(botao, "cursor-not-allowed text-muted-foreground opacity-50 hover:text-muted-foreground")}><Us /><span>EN</span></button>
          </Dica>
        </div>
        <SeloIndisponivel />
        {children}
      </div>
      {lang === "en" && (
        <div role="alert" className="relative grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border border-[#38bdf8]/20 bg-[#38bdf8]/10 px-4 py-3 text-sm text-[#38bdf8]">
          <IconInfoCircle className="size-4 translate-y-0.5" />
          <div className="col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground">Este vídeo só tem a versão em português.</div>
        </div>
      )}
    </>
  );
}
