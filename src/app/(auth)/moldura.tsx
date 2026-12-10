import type { ReactNode } from "react";
import { Idioma } from "./idioma";

const itens = [
  { d: "M13 10V3L4 14h7v7l9-11h-7z", t: "Automação Inteligente", s: "Gerencie múltiplas contas do Facebook de forma centralizada e automatize processos repetitivos" },
  { d: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z", t: "Uploads em Lote", s: "Crie e gerencie centenas de anúncios simultaneamente com nossa ferramenta de upload em massa" },
  { d: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z", t: "Analytics em Tempo Real", s: "Acompanhe resultados e métricas detalhadas das suas campanhas com dashboards em tempo real" },
];

// moldura das telas de acesso da referência: marca à esquerda (≥1024px) e cartão de 448px à direita
export function Moldura({ children, listras = true, rodape }: { children: ReactNode; listras?: boolean; rodape?: ReactNode }) {
  return (
    <div className="flex min-h-screen w-full">
      <div className="relative hidden overflow-hidden lg:flex lg:w-1/2">
        <div className="absolute inset-0 bg-gradient-to-br from-primary via-primary/90 to-destructive" />
        <div className="relative z-10 flex flex-col justify-between p-16 text-white">
          <div className="space-y-6">
            <div className="space-y-3">
              <h1 className="text-6xl leading-tight font-bold tracking-tight">AdsForge</h1>
              <div className="h-1 w-20 rounded-full bg-foreground/30" />
            </div>
            <p className="max-w-md text-2xl leading-relaxed font-light text-white/95">Plataforma profissional para automação de campanhas publicitárias no Facebook</p>
          </div>
          <div className="space-y-8">
            <div className="space-y-1"><h2 className="mb-6 text-sm font-semibold tracking-wider text-white/80 uppercase">Principais Funcionalidades</h2></div>
            <div className="grid gap-6">
              {itens.map((i) => (
                <div key={i.t} className="flex items-start gap-5">
                  <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-foreground/15 shadow-lg backdrop-blur-md">
                    <svg className="size-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={i.d} /></svg>
                  </div>
                  <div className="flex-1 pt-1">
                    <h3 className="mb-2 text-lg font-bold text-white">{i.t}</h3>
                    <p className="text-sm leading-relaxed text-white/85">{i.s}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-br from-muted via-background to-primary/10 p-6 lg:p-12">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-40 -right-40 size-80 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute -bottom-40 -left-40 size-96 rounded-full bg-destructive/10 blur-3xl" />
          <div className="absolute top-1/2 left-1/2 size-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/5 blur-3xl" />
          <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: "radial-gradient(circle at 2px 2px, var(--ring) 1px, transparent 0)", backgroundSize: "40px 40px" }} />
          {listras && <div className="absolute inset-0 opacity-[0.02]" style={{ backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 10px, var(--ring) 10px, var(--ring) 20px)" }} />}
        </div>
        <div className="relative z-10 w-full max-w-md">
          <div className="absolute -top-4 right-0 z-20"><Idioma /></div>
          {children}
          <div className="mt-8 text-center lg:hidden">
            <h2 className="mb-2 text-2xl font-bold text-foreground">AdsForge</h2>
            <p className="text-sm text-muted-foreground">Automação profissional de campanhas</p>
          </div>
        </div>
        {rodape}
      </div>
    </div>
  );
}

// cartão e partes medidos na referência (Card + CardHeader com faixa)
export const cartao = "flex flex-col gap-6 rounded-xl border border-border/50 bg-card/80 py-6 text-card-foreground shadow-2xl backdrop-blur-xl";
export const cabecalho = "grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 space-y-3 border-b border-border/10 bg-card/50 px-6 pb-6 backdrop-blur-sm";
export const titulo = "text-2xl font-bold text-foreground";
export const descricao = "text-base text-muted-foreground";
export const quadrado = "mx-auto mb-2 flex size-16 items-center justify-center rounded-[16px]";
export const rotulo = "flex items-center gap-2 text-sm font-semibold text-foreground select-none";
export const rotuloPadrao = "flex items-center gap-2 text-sm leading-none font-medium select-none";
export const campo = "w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground md:text-sm dark:bg-input/30 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";
export const principal = "inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-base font-semibold whitespace-nowrap text-white shadow-lg shadow-primary/25 outline-none transition-[color,box-shadow] hover:bg-primary/90 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50";
export const caixaErro = "rounded-lg border border-destructive bg-destructive/10 px-4 py-3 text-sm text-destructive";
export const olho = "absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-muted-foreground transition-colors hover:text-foreground";
export const linkVoltar = "inline-flex cursor-pointer items-center justify-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground";
