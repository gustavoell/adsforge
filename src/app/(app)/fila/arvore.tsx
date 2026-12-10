"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { X } from "lucide-react";
import { IconAlertCircle, IconArrowsMaximize, IconArrowsMinimize, IconBrowserCheck, IconBuildingStore, IconChevronDown, IconChevronRight, IconCopy, IconExternalLink, IconFolder, IconLayoutGrid } from "@/components/icons/tabler";
import { useState } from "react";
import { Dica } from "@/components/dica";
import { Button, buttonVariants } from "@/components/ui/button";
import { copyText } from "@/lib/copy";
import { erroAmigavel } from "@/lib/fila";
import { cn } from "@/lib/utils";

// "Detalhes do processamento" do lote aberto, como na referência: conta > campanha > conjunto > anúncio
// fbId/act (ID da conta no Facebook)/page são opcionais: o popover do item e a pílula da página só aparecem quando o servidor os manda
// code/subcode/userTitle/userMsg/raw (erro da Meta, migração 0012) dão o selo [código/subcódigo] e o "Detalhe do Facebook" da janela do erro
type Pagina = { id: string; name: string; picture: string | null };
type Detalhe = { code?: number | null; subcode?: number | null; userTitle?: string | null; userMsg?: string | null; raw?: string | null };
export type ItemArvore = { id: string; level: string; name: string; status: string; error: string | null; parentId: string | null; accountId: string; account: string; fbId?: string | null; act?: string | null; page?: Pagina | null } & Detalhe;
type No = { id: string; nome: string; nivel: string; status: string; erro: string | null; filhos: No[]; fbId?: string | null; act?: string | null; page?: Pagina | null } & Detalhe;

const ICONE: Record<string, [typeof IconBuildingStore, string]> = {
  conta: [IconBuildingStore, "text-success"], campaign: [IconFolder, "text-primary"], adset: [IconLayoutGrid, "text-orange-400"], ad: [IconBrowserCheck, "text-purple-400"],
};
const NIVEL: Record<string, string> = { conta: "Conta de anúncio", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };
const STATUS: Record<string, string> = { done: "Concluído", failed: "Falhou", running: "Processando", pending: "Pendente", canceled: "Cancelado" };
const tom = (s: string) => (s === "done" ? "border-success/25 bg-success/5" : s === "failed" ? "border-destructive/25 bg-destructive/5 dark:border-destructive/30 dark:bg-destructive/10" : "border-border/60 bg-muted/20");
const PLURAL: Record<string, string> = { campaign: "campaigns", adset: "adsets", ad: "ads" };
// link do Gerenciador de Anúncios com o item já selecionado (mesmo formato da referência)
const linkDe = (n: No) => `https://adsmanager.facebook.com/adsmanager/manage/${PLURAL[n.nivel] ?? "ads"}?selected_${n.nivel}_ids=${n.fbId}${n.act ? `&act=${n.act.replace(/^act_/, "")}` : ""}`;

// como na referência: a conta fica verde quando nada dela está na fila ou processando, mesmo com itens que falharam;
// sem nenhum item criado não é "Concluído": vermelha se algo falhou, neutra se tudo foi cancelado
const statusConta = (itens: ItemArvore[]) => {
  const tem = (s: string) => itens.some((i) => i.status === s);
  return tem("pending") || tem("running") ? "pending" : tem("done") ? "done" : tem("failed") ? "failed" : "canceled";
};

export function montarArvore(items: ItemArvore[]): No[] {
  const filhos = new Map<string | null, ItemArvore[]>();
  for (const i of items) filhos.set(i.parentId, [...(filhos.get(i.parentId) ?? []), i]);
  const no = (i: ItemArvore): No => ({
    id: i.id, nome: i.name, nivel: i.level, status: i.status, erro: i.error, fbId: i.fbId, act: i.act, page: i.page,
    code: i.code, subcode: i.subcode, userTitle: i.userTitle, userMsg: i.userMsg, raw: i.raw, filhos: (filhos.get(i.id) ?? []).map(no),
  });
  const contas = new Map<string, ItemArvore[]>();
  for (const i of items) contas.set(i.accountId, [...(contas.get(i.accountId) ?? []), i]);
  return [...contas].map(([id, its]) => ({
    id: `conta-${id}`, nome: its[0].account, nivel: "conta", status: statusConta(its), erro: null,
    filhos: its.filter((i) => !i.parentId || !items.some((p) => p.id === i.parentId)).map(no),
  }));
}

const comFilhos = (ns: No[]): string[] => ns.flatMap((n) => (n.filhos.length ? [n.id, ...comFilhos(n.filhos)] : []));

// popovers de ações da referência: embaixo, alinhados à esquerda, fundo popover, 150 ms
const caixaPop = "origin-[var(--transform-origin)] rounded-md border border-border bg-popover p-2 text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[side=bottom]:data-[starting-style]:-translate-y-2 data-[side=top]:data-[starting-style]:translate-y-2";
const gatilho = "cursor-pointer border border-transparent transition-colors hover:border-border/60 hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
const acao = "inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md border border-border/60 px-2 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted/60 [&_svg]:size-3";
const Foto = ({ p, className }: { p: Pagina; className: string }) => (
  <span className={cn("relative flex shrink-0 overflow-hidden rounded-full border border-border/40 bg-muted", className)}>
    {p.picture && /* eslint-disable-line @next/next/no-img-element */ <img src={p.picture} alt={`Foto da página ${p.name}`} referrerPolicy="no-referrer" loading="lazy" decoding="async" className="aspect-square size-full" />}
  </span>
);

function Acoes({ label, className, trigger, popupClassName, children }: { label: string; className: string; trigger: React.ReactNode; popupClassName: string; children: React.ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger aria-label={label} className={cn(gatilho, className)}>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-[70]">
          <Popover.Popup className={cn(caixaPop, popupClassName)}>{children}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Arvore({ items }: { items: ItemArvore[] }) {
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  // como na referência: começa em "Expandir" mesmo com tudo aberto; alterna com "Colapsar" (que deixa só as contas)
  const [tudoAberto, setTudoAberto] = useState(false);
  // item com falha aberto na janela de detalhe (fica guardado durante a animação de saída)
  const [falha, setFalha] = useState<{ n: No; aberta: boolean } | null>(null);
  const alternar = (id: string) => setFechados((f) => { const n = new Set(f); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const raiz = montarArvore(items);
  const alternarTudo = () => { setFechados(tudoAberto ? new Set(comFilhos(raiz)) : new Set()); setTudoAberto(!tudoAberto); };
  const rotuloTudo = tudoAberto ? "Colapsar todos os itens" : "Expandir todos os itens";

  const linha = (n: No, prof: number): React.ReactNode => {
    const [Icone, cor] = ICONE[n.nivel] ?? ICONE.ad;
    const aberto = !fechados.has(n.id);
    const falhou = n.status === "failed";
    const nivel = NIVEL[n.nivel] ?? n.nivel;
    const amig = n.erro ? erroAmigavel(n.code, n.subcode) : undefined;
    const nome = <><Icone className={`size-4 shrink-0 ${cor}`} /><span className={`truncate text-[13px] font-medium ${falhou ? "text-destructive" : "text-foreground/80"}`}>{n.nome}</span></>;
    return (
      <div key={n.id} className="overflow-hidden">
        {/* recuo de 12px por nível; a seta não ocupa espaço (-m-2), a folha reserva 16px, como na referência
            (sem shrink-0 o svg encolhe a 0 dentro do p-2 e a seta some, como lá) */}
        <div aria-label={`${nivel} ${n.nome}, status: ${STATUS[n.status] ?? n.status}`} className={`flex min-w-0 items-center gap-2.5 rounded-md border py-2 pr-3 text-xs transition-all ${tom(n.status)}`} style={{ paddingLeft: prof * 12 }}>
          {prof > 0 && <span aria-hidden className={`h-px w-3 shrink-0 ${falhou ? "bg-destructive/50" : "bg-muted-foreground/40"}`} />}
          {n.filhos.length > 0
            ? <button type="button" aria-label={aberto ? "Colapsar" : "Expandir"} aria-expanded={aberto} onClick={() => alternar(n.id)} className="-m-2 flex size-4 shrink-0 cursor-pointer items-center justify-center rounded p-2 text-muted-foreground transition-colors hover:bg-muted/40">{aberto ? <IconChevronDown className="size-3" /> : <IconChevronRight className="size-3" />}</button>
            : <span aria-hidden className="size-4 shrink-0" />}
          {prof > 0 && n.fbId ? (
            <Acoes label={`${nivel} ${n.nome}: clique para copiar ID, link ou abrir no Facebook`} className="group -mx-1 -my-0.5 flex min-w-0 items-center gap-1.5 rounded px-1 py-0.5" trigger={nome} popupClassName="w-auto min-w-[260px] max-w-[440px]">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{nivel}</p>
                <p className="mt-0.5 break-words text-sm font-semibold leading-tight">{n.nome}</p>
                <p className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground">{n.fbId}</p>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1">
                <button type="button" className={acao} onClick={() => void copyText(n.fbId!, "ID copiado!")}><IconCopy />Copiar ID</button>
                <button type="button" className={acao} onClick={() => void copyText(linkDe(n), "URL copiada!")}><IconCopy />Copiar link</button>
                <a href={linkDe(n)} target="_blank" rel="noopener noreferrer" className={acao}><IconExternalLink />Abrir em outra guia</a>
              </div>
            </Acoes>
          ) : (
            // sem popover: span simples nas falhas (como na referência); nos demais mantém a caixa do botão para a linha ter a mesma altura
            <span className={cn("flex min-w-0 items-center gap-1.5", prof > 0 && !falhou && "-mx-1 -my-0.5 rounded border border-transparent px-1 py-0.5")}>{nome}</span>
          )}
          {/* recolhido: nº de filhos diretos, como o selo da referência */}
          {!aberto && n.filhos.length > 0 && <span className="inline-flex h-4 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 px-1.5 text-[10px] font-medium text-primary sm:text-[9px]">{n.filhos.length}</span>}
          {n.page && (
            <span className="inline-flex min-w-0 shrink-0 items-center">
              <Acoes label={`Página ${n.page.name}: abrir ações da página (copiar nome ou ID)`} className="group -my-0.5 inline-flex max-w-[180px] items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 sm:max-w-[260px]"
                trigger={<><Foto p={n.page} className="size-4" /><span className="truncate text-[11px] font-medium leading-none text-foreground/75">{n.page.name}</span></>} popupClassName="w-auto min-w-[220px] max-w-[320px]">
                <div className="flex items-start gap-2">
                  <Foto p={n.page} className="mt-0.5 size-8" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold leading-tight">{n.page.name}</p>
                    <p className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground">{n.page.id}</p>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1">
                  <button type="button" className={acao} onClick={() => void copyText(n.page!.name, "Nome copiado!")}><IconCopy />Copiar nome</button>
                  <button type="button" className={acao} onClick={() => void copyText(n.page!.id, "ID copiado!")}><IconCopy />Copiar ID</button>
                </div>
              </Acoes>
            </span>
          )}
          {/* rodapé e aria-label em inglês fixo, como na referência */}
          {n.erro && (
            <Dica side="right" className="max-w-[min(90vw,32rem)] rounded-md leading-4" text={<><p className="font-medium text-destructive">Erro:</p><div className="space-y-1">{amig && <p className="text-xs font-semibold text-warning">{amig}</p>}<p className="whitespace-pre-wrap">{n.erro}</p><p className="text-[10px] italic text-muted-foreground">Click for full details.</p></div></>}>
              <button type="button" aria-label="Open error detail" onClick={() => setFalha({ n, aberta: true })} className="shrink-0 cursor-pointer rounded p-0.5 transition-colors hover:bg-destructive/15"><IconAlertCircle className="size-3.5 text-destructive" /></button>
            </Dica>
          )}
        </div>
        {aberto && n.filhos.length > 0 && (
          <div className="relative">
            <div aria-hidden className={`absolute bottom-2 top-0 w-px ${n.filhos.some((f) => f.status === "failed") ? "bg-destructive/30" : "bg-muted-foreground/20"}`} style={{ left: 25 + prof * 12 }} />
            {n.filhos.map((f) => linha(f, prof + 1))}
          </div>
        )}
      </div>
    );
  };

  const f = falha?.n;
  const [IconeFalha] = (f && ICONE[f.nivel]) || ICONE.ad;
  const amigavel = f && erroAmigavel(f.code, f.subcode);
  return (
    <div className="mt-4 border-t border-dashed border-border pt-4">
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-muted-foreground">Detalhes do processamento</span>
          <Dica text={rotuloTudo}>
            <button type="button" aria-label={rotuloTudo} onClick={alternarTudo} className="inline-flex h-6 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[10px] font-medium outline-none transition-[color,box-shadow] hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-accent/50">
              {tudoAberto ? <><IconArrowsMinimize className="size-3" />Colapsar</> : <><IconArrowsMaximize className="size-3" />Expandir</>}
            </button>
          </Dica>
        </div>
        <div className="grid grid-cols-4 gap-1 border-b border-border pb-1 text-center text-[10px] font-medium text-muted-foreground">
          {([["conta", IconBuildingStore, "text-success"], ["campanhas", IconFolder, "text-primary"], ["conjuntos", IconLayoutGrid, "text-orange-500"], ["anúncios", IconBrowserCheck, "text-purple-500"]] as const).map(([l, I, c]) => (
            <div key={l} className="flex items-center justify-center gap-1"><I className={`size-3 ${c}`} /><span>{l}</span></div>
          ))}
        </div>
        {raiz.length
          ? <div className="max-h-[500px] space-y-0.5 overflow-y-auto overflow-x-hidden">{raiz.map((n) => linha(n, 0))}</div>
          : <p className="py-2 text-xs text-muted-foreground">Este lote não tem itens.</p>}
      </div>

      {/* janela do erro como a da referência; sem "Como resolver" (passos não copiados), "Abrir Gerenciador de Contas" (não se sabe para quais
          erros aparece) e "Histórico de tentativas" (o AdsForge não guarda o log por tentativa) */}
      <Dialog.Root open={!!falha?.aberta} onOpenChange={(o) => setFalha((x) => (x ? { ...x, aberta: o } : x))}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 grid max-h-[85vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto overflow-x-hidden rounded-xl border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:max-w-2xl sm:gap-4 sm:p-6 [&>*]:min-w-0">
            <Dialog.Description className="sr-only">Visão detalhada de um item que falhou no envio em massa, incluindo causa e detalhe do Facebook.</Dialog.Description>
            {f && (<>
              <Dialog.Title className="flex items-start gap-2 pr-6 text-base font-semibold">
                <IconeFalha className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="mb-1 flex items-center gap-1.5">
                    <span className="flex h-5 w-fit items-center rounded-full border border-border bg-background px-1.5 text-[10px] font-medium">{(NIVEL[f.nivel] ?? f.nivel).toLowerCase()}</span>
                    {f.code != null && <span className="flex h-5 items-center rounded-full border border-zinc-600 bg-zinc-800 px-1.5 font-mono text-[10px] font-medium text-zinc-400">[{f.code}{f.subcode != null ? `/${f.subcode}` : ""}]</span>}
                  </span>
                  <span className="block break-words font-medium">{f.nome}</span>
                </span>
              </Dialog.Title>
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><IconAlertCircle className="size-3.5 text-warning" />O que deu errado</h3>
                {/* com texto amigável: ele em destaque e a mensagem crua abaixo, menor e apagada */}
                <div className="space-y-2 rounded-md border border-border bg-card/50 p-3">
                  {amigavel && <p className="text-sm font-medium text-foreground">{amigavel}</p>}
                  <p className={cn("whitespace-pre-wrap break-words", amigavel ? "text-[13px] leading-relaxed text-muted-foreground" : "text-sm font-medium text-foreground")}>{f.erro}</p>
                </div>
              </section>
              {(f.userTitle || f.userMsg || f.raw) && (
                <details className="rounded-md border border-blue-500/30 bg-blue-900/10">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">Detalhe do Facebook</summary>
                  <div className="space-y-1.5 px-3 pb-3 text-[12px] text-muted-foreground">
                    {([["Título", f.userTitle], ["Mensagem ao usuário", f.userMsg], ["Original", f.raw]] as const).map(([k, v]) => v && (
                      <p key={k} className={cn("whitespace-pre-wrap break-words", k === "Original" && "break-all font-mono text-[11px] opacity-70")}><span className="font-semibold">{k}: </span>{v}</p>
                    ))}
                  </div>
                </details>
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="outline" size="sm" className="h-8 gap-1.5 text-sm" onClick={() => void copyText(`${NIVEL[f.nivel] ?? f.nivel}: ${f.nome}\n${f.erro ?? ""}`, "Erro copiado!")}><IconCopy />Copiar</Button>
                <Dialog.Close className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-8 gap-1.5 text-sm")}><X />Fechar</Dialog.Close>
              </div>
            </>)}
            <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
