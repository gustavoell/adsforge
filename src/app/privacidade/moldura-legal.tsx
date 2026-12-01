import type { ReactNode } from "react";
import Link from "next/link";
import { Bai_Jamjuree } from "next/font/google";
import { Logo } from "@/components/logo";
import { ControlesLegal } from "./idioma-legal";

// fonte das páginas legais da referência; o Google só publica até o peso 700 (o 800 do título cai no 700, como lá)
const bai = Bai_Jamjuree({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });

// pontos de corte da referência são max-width inclusivos (1100, 768, 480); o max-[N] do Tailwind é "width < N", daí o +1
const degrade = "bg-[linear-gradient(135deg,#00a6e2,#00a6e2_25%,#ea5153_75%,#ea5153)]";

// moldura das páginas legais da referência (cabeçalho fixo, título em degradê, cartões e rodapé); as cores claras/escuras são as dela, só aqui dentro
export function Moldura({ titulo, subtitulo, atualizacao, children }: { titulo: string; subtitulo: string; atualizacao: string; children: ReactNode }) {
  return (
    <div className={`${bai.className} relative isolate min-h-screen bg-[#f1f0f4] leading-normal tracking-[-0.01em] text-[#0b0e1d] transition-[background-color,color] duration-300 dark:bg-[#0b0e1d] dark:text-[#f1f0f4]`}>
      <div aria-hidden className="pointer-events-none fixed -top-[20%] -left-[10%] -z-10 h-1/2 w-1/2 bg-[radial-gradient(circle,rgba(0,166,226,0.4)_0,transparent_70%)] opacity-35 blur-[120px] max-[769px]:opacity-30 max-[769px]:blur-[60px] dark:bg-[radial-gradient(circle,rgba(0,184,245,0.35)_0,transparent_70%)]" />
      <div aria-hidden className="pointer-events-none fixed -right-[10%] -bottom-[20%] -z-10 h-1/2 w-1/2 bg-[radial-gradient(circle,rgba(234,81,83,0.4)_0,transparent_70%)] opacity-25 blur-[120px] max-[769px]:opacity-30 max-[769px]:blur-[60px]" />

      <header className="fixed inset-x-0 top-0 z-[1000] flex items-center gap-12 border-b border-[rgba(11,14,29,0.08)] bg-[rgba(241,240,244,0.9)] px-8 py-3 backdrop-blur-[16px] max-[1101px]:px-6 max-[1101px]:py-4 max-[481px]:px-3 max-[481px]:py-2 dark:border-[rgba(163,204,238,0.12)] dark:bg-[rgba(11,14,29,0.85)]">
        <Link href="/login" className="flex items-center gap-3"><Logo /></Link>
        <div className="ml-auto flex items-center gap-3">
          <Link href="/login" className="rounded-[8px] px-4 py-2 text-[0.9rem] font-medium text-[#0b0e1d] transition-all duration-300 ease-[ease] max-[1101px]:hidden hover:text-[#00a6e2] dark:text-[#f1f0f4] dark:hover:text-[#00b8f5]">Fazer Login</Link>
        </div>
        <ControlesLegal />
      </header>

      <div className="flex min-h-screen flex-col pt-24 max-[769px]:pt-44">
        <main className="flex-1 px-[15%] pt-8 pb-16 max-[769px]:px-[4%] max-[769px]:pb-12">
          <div className="mb-12 text-center">
            <h1 className={`mb-4 ${degrade} bg-clip-text text-[3rem] leading-[1.2] max-[769px]:text-[2rem] font-extrabold text-transparent`}>{titulo}</h1>
            <p className="mb-6 text-[1.1rem] text-[#5a6070] dark:text-[#a3b1c6]">{subtitulo}</p>
            <span className="inline-block rounded-full border border-[rgba(11,14,29,0.08)] bg-white/5 px-4 py-2 text-[0.85rem] text-[#5a6070] dark:border-[rgba(163,204,238,0.12)] dark:text-[#a3b1c6]">📅 Última atualização: {atualizacao}</span>
          </div>
          {children}
        </main>
      </div>

      <footer className="relative z-10 mt-8 border-t border-[rgba(11,14,29,0.08)] px-[15%] pt-8 pb-6 text-[0.9rem] max-[769px]:px-4 max-[769px]:pt-12 max-[769px]:pb-8 dark:border-[rgba(163,204,238,0.12)]">
        <div className="mx-auto mb-8 flex max-w-[1200px] justify-between gap-8 max-[769px]:flex-wrap max-[481px]:flex-col max-[481px]:items-center max-[481px]:text-center">
          <div className="flex flex-col gap-5"><Logo /></div>
          <div>
            <h4 className="mb-6 text-[0.8rem] font-semibold tracking-[0.05em] text-[#0b0e1d] uppercase dark:text-[#f1f0f4]">Legal</h4>
            <Link href="/privacidade" className={linkRodape}>Política de Privacidade</Link>
            <Link href="/exclusao-de-dados" className={linkRodape}>Exclusão de Dados</Link>
          </div>
        </div>
        <div className="mt-8 text-center text-[0.8rem] text-[#5a6070] opacity-50 dark:text-[#a3b1c6]">© 2026 AdsForge. Todos os direitos reservados.</div>
      </footer>
    </div>
  );
}

const linkRodape = "mb-3 block text-[#5a6070] transition-[color] duration-200 ease-[ease] hover:text-[#00a6e2] hover:[text-shadow:0_0_10px_rgba(0,166,226,0.4)] dark:text-[#a3b1c6] dark:hover:text-[#00b8f5] dark:hover:[text-shadow:0_0_10px_rgba(0,184,245,0.35)]";

// cartão de seção (.content-card da referência) com o título de barra em degradê
export function Cartao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mb-8 rounded-[24px] border border-[rgba(11,14,29,0.08)] bg-white/[0.03] p-10 backdrop-blur-[12px] transition-[transform,border-color] duration-300 ease-[ease] hover:border-[rgba(0,166,226,0.3)] dark:border-[rgba(163,204,238,0.12)] dark:hover:border-[rgba(0,166,226,0.3)] max-[769px]:p-6 max-[481px]:px-4 [&_p]:mb-4 [&_p]:text-base [&_p]:leading-[1.7] [&_p]:text-[#5a6070] dark:[&_p]:text-[#a3b1c6] [&_p:last-child]:mb-0">
      <h2 className="mb-6 flex items-center gap-3 text-2xl leading-9 font-bold text-[#0b0e1d] before:block before:h-6 before:w-1 before:shrink-0 before:rounded-[2px] before:bg-[linear-gradient(135deg,#00a6e2,#00a6e2_25%,#ea5153_75%,#ea5153)] before:content-[''] dark:text-[#f1f0f4]">{titulo}</h2>
      {children}
    </section>
  );
}

const item = "my-4 list-none [&>li]:relative [&>li]:mb-3 [&>li]:pl-6 [&>li]:text-base [&>li]:text-[#5a6070] dark:[&>li]:text-[#a3b1c6] [&>li]:before:absolute [&>li]:before:left-0 [&>li]:before:font-bold [&>li]:before:text-[#00a6e2] dark:[&>li]:before:text-[#00b8f5]";
// lista com ✓ da referência; a numerada (passos da exclusão) põe o número no lugar do ✓
export const lista = `${item} [&>li]:before:content-['✓']`;
export const numerada = `${item} [&>li]:before:content-[counter(list-item)'.']`;
// .info-box da referência (sem margem: cada uso põe a sua)
export const destaque = "rounded-[16px] border border-[rgba(0,166,226,0.3)] bg-[rgba(0,166,226,0.1)] p-6 text-base text-[#0b0e1d] dark:text-[#f1f0f4]";
export const linkTexto = "text-[#0000ee] underline";
