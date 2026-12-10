"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Tip } from "@/components/tip";
import { IconCheck, IconChevronRight, IconPlus, IconRefresh } from "@/components/icons/tabler";
import { IconShare } from "@/components/icons/tabler-pixels";
import { Button } from "@/components/ui/button";
import type { CatalogInfo } from "@/lib/meta/catalogs";
import { cn } from "@/lib/utils";
import { SharePixel } from "../pixels/share-pixel";
import { NO_INFO, PIXEL_STATE_LABEL, type PixelState } from "../pixels/pixel-rules";
import { UpdatedAt, Avatar, CopyId, Picker } from "./catalog-view";
import { ProductSetsTab } from "./product-sets";
import { plural, bmLabel } from "./detail-logic";
import { DeleteCatalogDialog, CatalogMenu, RenameCatalogDialog, type CatalogAction } from "./dialogs";
import { FeedsTab } from "./feeds";
import { ProductsTab, LoadError, updateUrl } from "./products";

type Profile = { id: string; name: string };
export type PixelApp = { id: string; name: string; accounts: { id: string }[] };
type Tab = "produtos" | "conjuntos" | "fontes";
const TABS: [Tab, string][] = [["produtos", "Produtos"], ["conjuntos", "Conjuntos"], ["fontes", "Fontes de dados"]];
const REFRESH_LABELS: Record<Tab, [string, string]> = { produtos: ["Atualizar produtos", "Atualizando os produtos"], conjuntos: ["Atualizar conjuntos", "Atualizando os conjuntos"], fontes: ["Atualizar fontes de dados", "Atualizando as fontes de dados"] };
const outline = "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md border border-input bg-background shadow-xs outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50";

// summary parts separated by "·"; the clip hides the dot at the start of each wrapped line
function Summary({ parts }: { parts: React.ReactNode[] }) {
  return (
    <span className="block min-w-0 [clip-path:inset(-100vh_-100vw_-100vh_0)]">
      <span className="-ml-2.5 flex flex-wrap items-center gap-y-0.5">
        {parts.filter(Boolean).map((p, i) => <span key={i} className="relative inline-flex max-w-full min-w-0 items-center pl-2.5"><span aria-hidden className="absolute left-0 w-2.5 text-center">·</span>{p}</span>)}
      </span>
    </span>
  );
}

export function CatalogDetail({ profiles, profile, catalogId, info, error, pixelStatus, appPixels, updatedAt, isOwner }: {
  profiles: Profile[]; profile: Profile; catalogId: string; info: CatalogInfo | null; error: string | null; pixelStatus: Record<string, PixelState>;
  appPixels: PixelApp[]; updatedAt: string; isOwner: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<Tab>(() => (sp.get("aba") === "conjuntos" ? "conjuntos" : sp.get("aba") === "fontes" ? "fontes" : "produtos"));
  const [reloadKey, setReloadKey] = useState(0);
  const [tabLoading, setTabLoading] = useState(false);
  const refreshing = tabLoading && !!info; // without info no tab is mounted to call onTabLoaded()
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [readAt, setReadAt] = useState(updatedAt);
  const [counts, setCounts] = useState<Partial<Record<Tab, number>>>({});
  const [dialog, setDialog] = useState<CatalogAction | null>(null);
  const [creating, setCreating] = useState(false);
  const ctx = { connectionId: profile.id, catalogId };
  const name = info?.name ?? catalogId;
  const listHref = `/catalogo?perfil=${profile.id}`;
  const tabCounts = { ...counts, produtos: info?.products ?? undefined };

  const handleRefresh = () => {
    if (refreshing || pending) { toast("Já está atualizando."); return; }
    setTabLoading(!!info); setRefreshError(null); setReloadKey((r) => r + 1);
    start(() => router.refresh()); // header (name, product total, pixels)
  };
  const onTabLoaded = (a: Tab) => (e?: string, n?: number) => {
    setTabLoading(false); setReadAt(new Date().toISOString());
    setRefreshError(e ?? null);
    if (n !== undefined) setCounts((c) => ({ ...c, [a]: n }));
  };
  const switchTab = (a: Tab) => { setTab(a); setTabLoading(false); updateUrl({ aba: a === "produtos" ? null : a, q: null, situacao: null }); };

  const status = refreshing || pending ? REFRESH_LABELS[tab][1] : refreshError ?? (!info && error) ? `Não deu para atualizar: ${refreshError ?? error}` : null;
  const shareButton = isOwner && (
    <Button variant="outline" className="h-7 gap-1.5 px-2.5" aria-label={`Compartilhar um pixel com o catálogo ${name}`} onClick={() => setDialog("compartilhar")}><IconShare />Compartilhar</Button>
  );

  return (
    <div className="flex flex-col gap-3 pb-20 sm:pb-0">
      <h1 className="sr-only">Catálogo</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Picker
          aria={`Perfil: ${profile.name}`} className="sm:w-auto sm:max-w-xs" placeholder="Nome do perfil" searchAria="Buscar perfil" noResults="Nenhum perfil"
          content={<span className="flex min-w-0 items-center gap-2"><Avatar name={profile.name} /><span className="min-w-0 font-medium break-words">Perfil: {profile.name}</span></span>}
          options={profiles.map((p) => ({ id: p.id, searchText: p.name, content: <><Avatar name={p.name} /><span className="min-w-0 flex-1 break-words">{p.name}</span>{p.id === profile.id && <IconCheck className="size-3.5 shrink-0 text-primary" />}</> }))}
          // the catalog belongs to the profile: switching profiles goes back to that profile's list
          onPick={(id) => { if (id !== profile.id) router.push(`/catalogo?perfil=${id}`); }}
        />
        <nav aria-label="Você está em" className="min-w-0">
          <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
            <li><button type="button" onClick={() => router.push(listHref)} className="inline-flex h-auto cursor-pointer items-center gap-2 rounded-md px-0 py-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:underline">Catálogos</button></li>
            <li aria-hidden className="text-muted-foreground"><IconChevronRight className="size-4" /></li>
            <li aria-current="page" className="min-w-0 font-medium break-words [overflow-wrap:anywhere]">{name}</li>
          </ol>
        </nav>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {status ? <span role="status" className="text-xs text-muted-foreground">{status}</span> : <span role="status"><UpdatedAt key={readAt} iso={readAt} /></span>}
          <Tip text={REFRESH_LABELS[tab][0]}>
            <button type="button" aria-label={REFRESH_LABELS[tab][0]} onClick={handleRefresh} className={cn(outline, "size-8")}><IconRefresh className={cn("size-4", (refreshing || pending) && "animate-spin")} /></button>
          </Tip>
          {info && <CatalogMenu name={name} id={catalogId} bmId={info.bm?.id} isOwner={isOwner} onAction={setDialog} aria="Mais ações do catálogo" className={cn(outline, "size-9")} />}
          {isOwner && info && tab === "produtos" && <Button className="h-9 gap-1.5 px-3" onClick={() => setCreating(true)}><IconPlus />Novo produto</Button>}
        </div>
      </div>

      {!info ? (
        <LoadError text={error ?? "Não deu para ler este catálogo agora."} onRetry={() => start(() => router.refresh())} retrying={pending} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div role="tablist" aria-label="Partes do catálogo" className="inline-flex h-9 w-fit items-center justify-center rounded-lg bg-muted p-[3px] text-muted-foreground">
              {TABS.map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => switchTab(id)} className="inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap outline-none transition-[color,box-shadow] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-selected:border-input aria-selected:bg-input/30 aria-selected:text-foreground aria-selected:shadow-sm">
                  {label}{tabCounts[id] !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{tabCounts[id]!.toLocaleString("pt-BR")}</span>}
                </button>
              ))}
            </div>
            <div className="min-w-0 flex-1 text-sm text-muted-foreground">
              <Summary parts={[
                <CopyId key="id" id={catalogId} />,
                info.bm && <span key="bm" className="break-words [overflow-wrap:anywhere]">{bmLabel(info.bm.name)}</span>,
                info.products !== null && <span key="n" className="tabular-nums">{plural(info.products, "produto", "produtos")}</span>,
                !info.pixels ? (
                  <Tip key="px" text="Não deu para ler os pixels deste catálogo na última atualização."><span className="cursor-help">Pixels não lidos</span></Tip>
                ) : !info.pixels.length ? (
                  <span key="px" className="inline-flex flex-wrap items-center gap-2">
                    <Tip text="Sem pixel, o anúncio de catálogo não mede vendas."><span className="inline-flex cursor-help items-center gap-1 rounded-full border border-warning/20 bg-warning/8 px-2 py-0.5 text-xs font-medium text-warning"><span aria-hidden className="size-1.5 rounded-full bg-current" />Sem pixel</span></Tip>
                    {shareButton}
                  </span>
                ) : (
                  <ul key="px" className="flex min-w-0 flex-wrap gap-1">
                    {info.pixels.map((p) => {
                      const s = pixelStatus[p.id] ? PIXEL_STATE_LABEL[pixelStatus[p.id]] : NO_INFO;
                      return (
                        <li key={p.id}>
                          <Tip text={`ID ${p.id}, ${s}`}>
                            <button type="button" aria-label={`${p.name}, ID ${p.id}, ${s}`} className="inline-flex min-h-6 cursor-help items-center gap-1 rounded-full border px-2 py-0.5 text-left text-xs text-foreground">
                              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50" /><span className="break-words">{p.name}</span>
                            </button>
                          </Tip>
                        </li>
                      );
                    })}
                  </ul>
                ),
              ]} />
            </div>
          </div>

          {tab === "produtos" && (
            <ProductsTab ctx={ctx} catalogName={name} bmId={info.bm?.id ?? null} total={info.products} isOwner={isOwner} reloadKey={reloadKey} onLoaded={onTabLoaded("produtos")}
              creating={creating} onCreatingChange={setCreating} onChanged={() => start(() => router.refresh())} />
          )}
          {tab === "conjuntos" && <ProductSetsTab ctx={ctx} isOwner={isOwner} reloadKey={reloadKey} onLoaded={onTabLoaded("conjuntos")} />}
          {tab === "fontes" && <FeedsTab ctx={ctx} reloadKey={reloadKey} onLoaded={onTabLoaded("fontes")} />}
        </>
      )}

      {dialog === "renomear" && <RenameCatalogDialog ctx={ctx} name={name} onClose={() => setDialog(null)} onDone={() => start(() => router.refresh())} />}
      {dialog === "excluir" && <DeleteCatalogDialog ctx={ctx} name={name} products={info?.products ?? null} onClose={() => setDialog(null)} onDone={() => router.push(listHref)} />}
      {dialog === "compartilhar" && <SharePixel target={{ kind: "catalogos", pixelId: null, checked: [catalogId] }} onClose={() => setDialog(null)} pixels={appPixels} accounts={[]} bms={[]} />}
    </div>
  );
}
