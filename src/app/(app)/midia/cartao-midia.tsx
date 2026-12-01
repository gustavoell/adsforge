"use client";
import { Film } from "lucide-react";
import { IconCheck, IconCopy, IconDownload, IconPhoto } from "@/components/icons/tabler";
import { IconEdit } from "@/components/icons/tabler-midia";
import { IconMaximize } from "@/components/icons/tabler-midia-criar";
import { copyText } from "@/lib/copy";
import { cn } from "@/lib/utils";
import type { MediaOpt } from "../criar-campanha/types";

const MiB = 1024 * 1024;
// formatos da referência: lista "0.16 MB"; grade e detalhes "163.0 KB" / "3.6 MB" com a proporção "1:1"
export const mb = (b: number) => `${(b / MiB).toFixed(2)} MB`;
export const kbOuMb = (b: number) => (b < MiB ? `${(b / 1024).toFixed(1)} KB` : `${(b / MiB).toFixed(1)} MB`);
const mdc = (a: number, b: number): number => (b ? mdc(b, a % b) : a);
export const proporcao = (w: number, h: number) => { const d = mdc(w, h); return w / d <= 50 && h / d <= 50 ? `${w / d}:${h / d}` : `${(w / h).toFixed(2)}:1`; };

const foco = "cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
// fundos trocam na hora (só cor e anel fazem transição), como na referência
const acao = `flex size-8 items-center justify-center rounded-[8px] bg-[#ea5153] text-white transition-[color,box-shadow] hover:bg-[#ea5153]/80 ${foco}`;
// URL assinada é de outro domínio: o Chrome ignora o atributo download, então o Storage manda o anexo (Content-Disposition) pelo parâmetro
export const baixar = (link: string, nome: string) => `${link}${link.includes("?") ? "&" : "?"}download=${encodeURIComponent(nome)}`;
// caixa de seleção da referência (input nativo escondido para teclado/leitor de tela); o foco vem de cada vista
export const caixa = (on: boolean, cls: string) => cn("flex shrink-0 items-center justify-center rounded-[4px] border-2 transition-all", on && "border-primary bg-primary", cls);

type Props = {
  m: MediaOpt; on: boolean;
  url?: string | null; // link de Copiar URL / Download (Biblioteca: também o do vídeo); padrão = miniatura
  marcar?: (shift: boolean) => void; // sem ele (somente leitura) o cartão não tem caixa nem marca no clique
  onVer: () => void; onDetalhes: () => void;
  rodape?: React.ReactNode; // ações do rodapé (Biblioteca: estrela, renomear, excluir)
  extra?: React.ReactNode; // sobre a imagem (Biblioteca: "Enviando…" / "Erro")
} & Omit<React.LiHTMLAttributes<HTMLLIElement>, "onClick">;

// cartão da grade da referência (Biblioteca e passo 1 do assistente): clicar marca; no hover a imagem escurece e mostra 4 ações
export function CartaoMidia({ m, on, url, marcar, onVer, onDetalhes, rodape, extra, className, ...li }: Props) {
  const Tipo = m.kind === "video" ? Film : IconPhoto;
  const pare = (e: React.SyntheticEvent) => e.stopPropagation();
  const link = url ?? m.thumb;
  return (
    <li {...li} onClick={(e) => marcar?.(e.shiftKey)} className={cn("group cursor-pointer overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all hover:ring-2 hover:ring-primary/50", on && "bg-primary/5 ring-2 ring-primary", className)}>
      <div className="relative aspect-square">
        {/* como na referência: Tab para na imagem (marca/desmarca), depois na caixa e depois nas 4 ações */}
        {marcar && <button type="button" aria-label={`${on ? "Desmarcar" : "Selecionar"} ${m.name}`} onClick={(e) => { pare(e); marcar(e.shiftKey); }} className="absolute inset-0 z-[1] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary" />}
        <div className="flex size-full items-center justify-center bg-muted text-muted-foreground">
          {m.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt={m.name} loading="lazy" draggable={false} className="pointer-events-none size-full select-none object-contain" /> : <Tipo className="size-5" />}
        </div>
        {marcar && (
          <>
            <input type="checkbox" checked={on} onChange={() => {}} onClick={(e) => { pare(e); marcar(e.shiftKey); }} aria-label={`${on ? "Desmarcar" : "Selecionar"} ${m.name}`} className="peer sr-only" />
            <span aria-hidden title={on ? "Desmarcar" : "Selecionar"} className={caixa(on, cn("absolute right-2 top-2 z-[3] size-6 peer-focus-visible:ring-2 peer-focus-visible:ring-inset peer-focus-visible:ring-primary", !on && "border-gray-600 bg-black/60 hover:border-primary/70"))}>{on && <IconCheck className="size-4 text-white" />}</span>
          </>
        )}
        {link && (
          // a referência acende só no hover; aqui também com foco de teclado numa ação, senão o botão focado fica invisível.
          // z-[2]: mesmo invisível (sem hover, no toque) fica acima do botão transparente, então ação e vão não marcam
          <div className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/0 opacity-0 transition-[opacity,background-color] duration-150 group-hover:bg-black/40 group-hover:opacity-100 has-[:focus-visible]:bg-black/40 has-[:focus-visible]:opacity-100">
            {/* o vão entre as ações não marca o criativo, como na referência */}
            <div onClick={pare} className="pointer-events-auto z-[3] grid grid-cols-2 gap-1.5">
              {([[IconMaximize, "Ver em tela cheia", onVer], [IconEdit, "Editar detalhes", onDetalhes], [IconCopy, "Copiar URL", () => void copyText(link, "URL copiada!")]] as const).map(([Icone, t, fn]) => (
                <button key={t} type="button" title={t} aria-label={`${t}: ${m.name}`} onClick={(e) => { pare(e); fn(); }} className={acao}><Icone className="size-4" /></button>
              ))}
              <a href={baixar(link, m.name)} download={m.name} title="Download" aria-label={`Download: ${m.name}`} onClick={pare} className={acao}><IconDownload className="size-4" /></a>
            </div>
          </div>
        )}
        <span className="pointer-events-none absolute left-2 top-2 z-[2] inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white"><Tipo className="mr-1 size-3" />{m.kind === "video" ? "Vídeo" : "Imagem"}</span>
        {extra}
      </div>
      <div className="flex items-start justify-between gap-2 p-2 sm:p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={m.name}>{m.name}</p>
          <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            {m.sizeBytes ? <span>{kbOuMb(m.sizeBytes)}</span> : null}
            {m.sizeBytes && m.width && m.height ? <span>•</span> : null}
            {m.width && m.height ? <span>{proporcao(m.width, m.height)}</span> : null}
          </p>
        </div>
        {rodape && <div onClick={pare} className="flex shrink-0 items-center">{rodape}</div>}
      </div>
    </li>
  );
}
