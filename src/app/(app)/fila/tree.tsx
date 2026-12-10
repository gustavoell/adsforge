"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { X } from "lucide-react";
import { IconAlertCircle, IconArrowsMaximize, IconArrowsMinimize, IconBrowserCheck, IconBuildingStore, IconChevronDown, IconChevronRight, IconCopy, IconExternalLink, IconFolder, IconLayoutGrid } from "@/components/icons/tabler";
import { useState } from "react";
import { Tip } from "@/components/tip";
import { Button, buttonVariants } from "@/components/ui/button";
import { copyText } from "@/lib/copy";
import { friendlyError } from "@/lib/queue";
import { cn } from "@/lib/utils";

// "Detalhes do processamento" of the open job, as in the reference: account > campaign > ad set > ad
// fbId/act (Facebook account ID)/page are optional: the item popover and the page pill only show when the server sends them
// code/subcode/userTitle/userMsg/raw (Meta error, migration 0012) give the [code/subcode] badge and the "Detalhe do Facebook" of the error dialog
type PageRef = { id: string; name: string; picture: string | null };
type MetaErrorDetail = { code?: number | null; subcode?: number | null; userTitle?: string | null; userMsg?: string | null; raw?: string | null };
export type TreeItem = { id: string; level: string; name: string; status: string; error: string | null; parentId: string | null; accountId: string; account: string; fbId?: string | null; act?: string | null; page?: PageRef | null } & MetaErrorDetail;
type TreeNode = { id: string; name: string; level: string; status: string; error: string | null; children: TreeNode[]; fbId?: string | null; act?: string | null; page?: PageRef | null } & MetaErrorDetail;

const ICON: Record<string, [typeof IconBuildingStore, string]> = {
  conta: [IconBuildingStore, "text-success"], campaign: [IconFolder, "text-primary"], adset: [IconLayoutGrid, "text-orange-400"], ad: [IconBrowserCheck, "text-purple-400"],
};
const LEVEL: Record<string, string> = { conta: "Conta de anúncio", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };
const STATUS: Record<string, string> = { done: "Concluído", failed: "Falhou", running: "Processando", pending: "Pendente", canceled: "Cancelado" };
const tone = (s: string) => (s === "done" ? "border-success/25 bg-success/5" : s === "failed" ? "border-destructive/25 bg-destructive/5 dark:border-destructive/30 dark:bg-destructive/10" : "border-border/60 bg-muted/20");
const PLURAL: Record<string, string> = { campaign: "campaigns", adset: "adsets", ad: "ads" };
// Ads Manager link with the item already selected (same format as the reference)
const linkOf = (n: TreeNode) => `https://adsmanager.facebook.com/adsmanager/manage/${PLURAL[n.level] ?? "ads"}?selected_${n.level}_ids=${n.fbId}${n.act ? `&act=${n.act.replace(/^act_/, "")}` : ""}`;

// as in the reference: the account turns green when nothing of it is queued or processing, even with failed items;
// with no item created it is not "Concluído": red if something failed, neutral if everything was canceled
const accountStatus = (items: TreeItem[]) => {
  const has = (s: string) => items.some((i) => i.status === s);
  return has("pending") || has("running") ? "pending" : has("done") ? "done" : has("failed") ? "failed" : "canceled";
};

export function buildTree(items: TreeItem[]): TreeNode[] {
  const children = new Map<string | null, TreeItem[]>();
  for (const i of items) children.set(i.parentId, [...(children.get(i.parentId) ?? []), i]);
  const no = (i: TreeItem): TreeNode => ({
    id: i.id, name: i.name, level: i.level, status: i.status, error: i.error, fbId: i.fbId, act: i.act, page: i.page,
    code: i.code, subcode: i.subcode, userTitle: i.userTitle, userMsg: i.userMsg, raw: i.raw, children: (children.get(i.id) ?? []).map(no),
  });
  const accounts = new Map<string, TreeItem[]>();
  for (const i of items) accounts.set(i.accountId, [...(accounts.get(i.accountId) ?? []), i]);
  return [...accounts].map(([id, its]) => ({
    id: `conta-${id}`, name: its[0].account, level: "conta", status: accountStatus(its), error: null,
    children: its.filter((i) => !i.parentId || !items.some((p) => p.id === i.parentId)).map(no),
  }));
}

const withChildren = (ns: TreeNode[]): string[] => ns.flatMap((n) => (n.children.length ? [n.id, ...withChildren(n.children)] : []));

// reference action popovers: below, aligned left, popover background, 150 ms
const popBox = "origin-[var(--transform-origin)] rounded-md border border-border bg-popover p-2 text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[side=bottom]:data-[starting-style]:-translate-y-2 data-[side=top]:data-[starting-style]:translate-y-2";
const triggerCls = "cursor-pointer border border-transparent transition-colors hover:border-border/60 hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
const action = "inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md border border-border/60 px-2 py-1.5 text-[11px] font-medium transition-colors hover:bg-muted/60 [&_svg]:size-3";
const Photo = ({ p, className }: { p: PageRef; className: string }) => (
  <span className={cn("relative flex shrink-0 overflow-hidden rounded-full border border-border/40 bg-muted", className)}>
    {p.picture && /* eslint-disable-line @next/next/no-img-element */ <img src={p.picture} alt={`Foto da página ${p.name}`} referrerPolicy="no-referrer" loading="lazy" decoding="async" className="aspect-square size-full" />}
  </span>
);

function Actions({ label, className, trigger, popupClassName, children }: { label: string; className: string; trigger: React.ReactNode; popupClassName: string; children: React.ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger aria-label={label} className={cn(triggerCls, className)}>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-[70]">
          <Popover.Popup className={cn(popBox, popupClassName)}>{children}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Tree({ items }: { items: TreeItem[] }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  // as in the reference: starts at "Expandir" even with everything open; toggles with "Colapsar" (which leaves only the accounts)
  const [allOpen, setAllOpen] = useState(false);
  // failed item opened in the detail dialog (kept during the exit animation)
  const [fail, setFail] = useState<{ n: TreeNode; open: boolean } | null>(null);
  const toggle = (id: string) => setClosed((f) => { const n = new Set(f); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const root = buildTree(items);
  const toggleAll = () => { setClosed(allOpen ? new Set(withChildren(root)) : new Set()); setAllOpen(!allOpen); };
  const allLabel = allOpen ? "Colapsar todos os itens" : "Expandir todos os itens";

  const row = (n: TreeNode, depth: number): React.ReactNode => {
    const [Icon, color] = ICON[n.level] ?? ICON.ad;
    const open = !closed.has(n.id);
    const failed = n.status === "failed";
    const level = LEVEL[n.level] ?? n.level;
    const friendly = n.error ? friendlyError(n.code, n.subcode) : undefined;
    const name = <><Icon className={`size-4 shrink-0 ${color}`} /><span className={`truncate text-[13px] font-medium ${failed ? "text-destructive" : "text-foreground/80"}`}>{n.name}</span></>;
    return (
      <div key={n.id} className="overflow-hidden">
        {/* 12px indent per level; the arrow takes no space (-m-2), the leaf reserves 16px, as in the reference
            (without shrink-0 the svg shrinks to 0 inside the p-2 and the arrow disappears, as there) */}
        <div aria-label={`${level} ${n.name}, status: ${STATUS[n.status] ?? n.status}`} className={`flex min-w-0 items-center gap-2.5 rounded-md border py-2 pr-3 text-xs transition-all ${tone(n.status)}`} style={{ paddingLeft: depth * 12 }}>
          {depth > 0 && <span aria-hidden className={`h-px w-3 shrink-0 ${failed ? "bg-destructive/50" : "bg-muted-foreground/40"}`} />}
          {n.children.length > 0
            ? <button type="button" aria-label={open ? "Colapsar" : "Expandir"} aria-expanded={open} onClick={() => toggle(n.id)} className="-m-2 flex size-4 shrink-0 cursor-pointer items-center justify-center rounded p-2 text-muted-foreground transition-colors hover:bg-muted/40">{open ? <IconChevronDown className="size-3" /> : <IconChevronRight className="size-3" />}</button>
            : <span aria-hidden className="size-4 shrink-0" />}
          {depth > 0 && n.fbId ? (
            <Actions label={`${level} ${n.name}: clique para copiar ID, link ou abrir no Facebook`} className="group -mx-1 -my-0.5 flex min-w-0 items-center gap-1.5 rounded px-1 py-0.5" trigger={name} popupClassName="w-auto min-w-[260px] max-w-[440px]">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{level}</p>
                <p className="mt-0.5 break-words text-sm font-semibold leading-tight">{n.name}</p>
                <p className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground">{n.fbId}</p>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1">
                <button type="button" className={action} onClick={() => void copyText(n.fbId!, "ID copiado!")}><IconCopy />Copiar ID</button>
                <button type="button" className={action} onClick={() => void copyText(linkOf(n), "URL copiada!")}><IconCopy />Copiar link</button>
                <a href={linkOf(n)} target="_blank" rel="noopener noreferrer" className={action}><IconExternalLink />Abrir em outra guia</a>
              </div>
            </Actions>
          ) : (
            // no popover: plain span on failures (as in the reference); on the others it keeps the button box so the row has the same height
            <span className={cn("flex min-w-0 items-center gap-1.5", depth > 0 && !failed && "-mx-1 -my-0.5 rounded border border-transparent px-1 py-0.5")}>{name}</span>
          )}
          {/* collapsed: number of direct children, like the reference badge */}
          {!open && n.children.length > 0 && <span className="inline-flex h-4 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 px-1.5 text-[10px] font-medium text-primary sm:text-[9px]">{n.children.length}</span>}
          {n.page && (
            <span className="inline-flex min-w-0 shrink-0 items-center">
              <Actions label={`Página ${n.page.name}: abrir ações da página (copiar nome ou ID)`} className="group -my-0.5 inline-flex max-w-[180px] items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 sm:max-w-[260px]"
                trigger={<><Photo p={n.page} className="size-4" /><span className="truncate text-[11px] font-medium leading-none text-foreground/75">{n.page.name}</span></>} popupClassName="w-auto min-w-[220px] max-w-[320px]">
                <div className="flex items-start gap-2">
                  <Photo p={n.page} className="mt-0.5 size-8" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold leading-tight">{n.page.name}</p>
                    <p className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground">{n.page.id}</p>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1">
                  <button type="button" className={action} onClick={() => void copyText(n.page!.name, "Nome copiado!")}><IconCopy />Copiar nome</button>
                  <button type="button" className={action} onClick={() => void copyText(n.page!.id, "ID copiado!")}><IconCopy />Copiar ID</button>
                </div>
              </Actions>
            </span>
          )}
          {/* footer and aria-label in fixed English, as in the reference */}
          {n.error && (
            <Tip side="right" className="max-w-[min(90vw,32rem)] rounded-md leading-4" text={<><p className="font-medium text-destructive">Erro:</p><div className="space-y-1">{friendly && <p className="text-xs font-semibold text-warning">{friendly}</p>}<p className="whitespace-pre-wrap">{n.error}</p><p className="text-[10px] italic text-muted-foreground">Click for full details.</p></div></>}>
              <button type="button" aria-label="Open error detail" onClick={() => setFail({ n, open: true })} className="shrink-0 cursor-pointer rounded p-0.5 transition-colors hover:bg-destructive/15"><IconAlertCircle className="size-3.5 text-destructive" /></button>
            </Tip>
          )}
        </div>
        {open && n.children.length > 0 && (
          <div className="relative">
            <div aria-hidden className={`absolute bottom-2 top-0 w-px ${n.children.some((f) => f.status === "failed") ? "bg-destructive/30" : "bg-muted-foreground/20"}`} style={{ left: 25 + depth * 12 }} />
            {n.children.map((f) => row(f, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const f = fail?.n;
  const [FailureIcon] = (f && ICON[f.level]) || ICON.ad;
  const friendlyText = f && friendlyError(f.code, f.subcode);
  return (
    <div className="mt-4 border-t border-dashed border-border pt-4">
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-muted-foreground">Detalhes do processamento</span>
          <Tip text={allLabel}>
            <button type="button" aria-label={allLabel} onClick={toggleAll} className="inline-flex h-6 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[10px] font-medium outline-none transition-[color,box-shadow] hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-accent/50">
              {allOpen ? <><IconArrowsMinimize className="size-3" />Colapsar</> : <><IconArrowsMaximize className="size-3" />Expandir</>}
            </button>
          </Tip>
        </div>
        <div className="grid grid-cols-4 gap-1 border-b border-border pb-1 text-center text-[10px] font-medium text-muted-foreground">
          {([["conta", IconBuildingStore, "text-success"], ["campanhas", IconFolder, "text-primary"], ["conjuntos", IconLayoutGrid, "text-orange-500"], ["anúncios", IconBrowserCheck, "text-purple-500"]] as const).map(([l, I, c]) => (
            <div key={l} className="flex items-center justify-center gap-1"><I className={`size-3 ${c}`} /><span>{l}</span></div>
          ))}
        </div>
        {root.length
          ? <div className="max-h-[500px] space-y-0.5 overflow-y-auto overflow-x-hidden">{root.map((n) => row(n, 0))}</div>
          : <p className="py-2 text-xs text-muted-foreground">Este lote não tem itens.</p>}
      </div>

      {/* error dialog like the reference's; without "Como resolver" (steps not copied), "Abrir Gerenciador de Contas" (unknown for which
          errors it shows) and "Histórico de tentativas" (AdsForge does not keep a per-attempt log) */}
      <Dialog.Root open={!!fail?.open} onOpenChange={(o) => setFail((x) => (x ? { ...x, open: o } : x))}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 grid max-h-[85vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto overflow-x-hidden rounded-xl border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:max-w-2xl sm:gap-4 sm:p-6 [&>*]:min-w-0">
            <Dialog.Description className="sr-only">Visão detalhada de um item que falhou no envio em massa, incluindo causa e detalhe do Facebook.</Dialog.Description>
            {f && (<>
              <Dialog.Title className="flex items-start gap-2 pr-6 text-base font-semibold">
                <FailureIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="mb-1 flex items-center gap-1.5">
                    <span className="flex h-5 w-fit items-center rounded-full border border-border bg-background px-1.5 text-[10px] font-medium">{(LEVEL[f.level] ?? f.level).toLowerCase()}</span>
                    {f.code != null && <span className="flex h-5 items-center rounded-full border border-zinc-600 bg-zinc-800 px-1.5 font-mono text-[10px] font-medium text-zinc-400">[{f.code}{f.subcode != null ? `/${f.subcode}` : ""}]</span>}
                  </span>
                  <span className="block break-words font-medium">{f.name}</span>
                </span>
              </Dialog.Title>
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><IconAlertCircle className="size-3.5 text-warning" />O que deu errado</h3>
                {/* with friendly text: it highlighted and the raw message below, smaller and dimmed */}
                <div className="space-y-2 rounded-md border border-border bg-card/50 p-3">
                  {friendlyText && <p className="text-sm font-medium text-foreground">{friendlyText}</p>}
                  <p className={cn("whitespace-pre-wrap break-words", friendlyText ? "text-[13px] leading-relaxed text-muted-foreground" : "text-sm font-medium text-foreground")}>{f.error}</p>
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
                <Button variant="outline" size="sm" className="h-8 gap-1.5 text-sm" onClick={() => void copyText(`${LEVEL[f.level] ?? f.level}: ${f.name}\n${f.error ?? ""}`, "Erro copiado!")}><IconCopy />Copiar</Button>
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
