"use client";
import { useState } from "react";
import { IconSearch } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { listFeedsAction } from "./actions";
import { CopyId } from "./catalog-view";
import { useLoader } from "./product-sets";
import { feedInterval, plural, feedType, emptyCount } from "./detail-logic";
import type { Ctx } from "./dialogs";
import { searchInputClass, emptyBox, LoadError, ListSkeleton } from "./products";

const formatWhen = (s?: string) => {
  const t = s ? Date.parse(s.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
};

// read-only: AdsForge does not create data feeds (the reference's "arquivo de vídeo" type is left out)
export function FeedsTab({ ctx, reloadKey: reloadKey, onLoaded: onLoaded }: { ctx: Ctx; reloadKey: number; onLoaded: (error?: string, n?: number) => void }) {
  const l = useLoader(() => listFeedsAction(ctx), reloadKey, onLoaded, "Não deu para ler as fontes de dados deste catálogo agora.");
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const all = l.items ?? [];
  const list = all.filter((f) => !t || (f.name ?? f.id).toLowerCase().includes(t));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-auto sm:max-w-88 sm:flex-[1_1_14rem]">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} placeholder="Fonte de dados" aria-label="Buscar fonte de dados pelo nome" className={searchInputClass} />
        </label>
        {all.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{t ? `${list.length} de ${plural(all.length, "fonte de dados", "fontes de dados")}` : plural(all.length, "fonte de dados", "fontes de dados")}</span>}
      </div>
      {l.loading && !l.items ? <ListSkeleton />
        : l.error ? <LoadError text={l.error} onRetry={l.tentar} retrying={l.loading} />
        : !all.length ? <div className={emptyBox}>{emptyCount(0, "fonte de dados", "fontes de dados")}</div>
        : !list.length ? <div className={emptyBox}><span>Nenhuma fonte de dados com esse nome.</span><Button variant="outline" className="h-8 px-3" onClick={() => setQ("")}>Limpar busca</Button></div>
        : (
          <ul aria-label="Fontes de dados do catálogo" className="@container divide-y rounded-lg border">
            {list.map((f) => {
              const lastUpload = formatWhen(f.latest_upload?.end_time ?? f.latest_upload?.start_time);
              const interval = feedInterval(f.schedule?.interval);
              return (
                <li key={f.id} className="grid grid-cols-1 gap-x-3 gap-y-1 px-3 py-3 @2xl:min-h-14 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_8rem_minmax(0,13rem)] @2xl:items-center">
                  <div className="flex min-w-0 flex-col items-start gap-1"><span className="text-sm font-medium break-words">{f.name ?? f.id}</span><CopyId id={f.id} /></div>
                  <span className="text-sm">{feedType(f.schedule)}{interval && ` · ${interval}`}</span>
                  <span className="text-sm text-muted-foreground tabular-nums">{f.product_count === undefined ? "-" : plural(f.product_count, "produto", "produtos")}</span>
                  <span className="text-xs text-muted-foreground">{lastUpload ? `Última atualização: ${lastUpload}` : "Nenhum envio ainda"}</span>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
