"use client";
import { Film, Image as ImageIcon, Images, LayoutGrid, List, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { mediaLine, paginate } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import { Uploader } from "../../midia/uploader";
import type { MediaOpt, StepProps } from "../types";
import { field, Section } from "./ui";
import { Select } from "@/components/app/select";

const SIZES = [20, 50, 100];

function Thumb({ m, className }: { m: MediaOpt; className?: string }) {
  return (
    <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
      {m.thumb ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.thumb} alt={m.name} loading="lazy" className="size-full object-cover" /> : m.kind === "video" ? <Film className="size-5" /> : <ImageIcon className="size-5" />}
    </div>
  );
}

export function Criativos({ cfg, set, ui, setUI, lk }: StepProps) {
  const sel = cfg.creatives ?? [];
  const byId = new Map(lk.media.map((m) => [m.id, m]));
  const [view, setView] = useState<"grid" | "list">("list");
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState<"" | "image" | "video">("");
  const [pg, setPg] = useState(0);
  const [size, setSize] = useState(20);

  const apply = (creatives: string[]) => set({ creatives });
  const toggle = (id: string) => apply(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const move = (i: number, d: number) => {
    const next = [...sel];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    apply(next);
  };
  const filtered = lk.media.filter((m) => (!tipo || m.kind === tipo) && m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const page = paginate(filtered, pg, size);

  if (lk.media.length === 0) {
    return (
      <EmptyState
        icon={Images} title="Sua biblioteca está vazia" text="Envie arquivos, importe do Google Drive ou abra a biblioteca para organizar sua mídia."
        action={<div className="flex flex-wrap items-center justify-center gap-2"><Uploader pasta={null} /><Link href="/midia" className="text-[14px] underline">Ir para a biblioteca</Link></div>}
      />
    );
  }

  return (
    <div className="space-y-3">
      <Section
        icon={Images}
        title={<>Selecione os criativos {sel.length > 0 && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium tabular-nums text-primary">{sel.length}</span>}{sel.length > 0 && <button type="button" onClick={() => apply([])} className="text-[12px] font-normal text-muted-foreground hover:text-foreground">Remover seleção</button>}</>}
        right={
          <div className="flex items-center gap-2">
            <div className="flex rounded-[8px] border border-border p-0.5">
              <button type="button" aria-label="Ver em grade" aria-pressed={view === "grid"} onClick={() => setView("grid")} className={cn("flex size-8 items-center justify-center rounded-[6px] transition-colors", view === "grid" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground")}><LayoutGrid className="size-4" /></button>
              <button type="button" aria-label="Ver em lista" aria-pressed={view === "list"} onClick={() => setView("list")} className={cn("flex size-8 items-center justify-center rounded-[6px] transition-colors", view === "list" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground")}><List className="size-4" /></button>
            </div>
            <Uploader pasta={null} uploadLabel="Fazer Upload" uploadClassName="bg-gradient-to-r from-fuchsia-500 to-violet-600 text-white shadow-md shadow-fuchsia-600/25 hover:brightness-110" />
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPg(0); }} placeholder="Buscar criativos por nome..." aria-label="Buscar criativos" className={`${field} w-full pl-8`} />
          </div>
          <Select aria-label="Tipo" value={tipo} onChange={(e) => { setTipo(e.target.value as typeof tipo); setPg(0); }} className={`${field} w-40`}>
            <option value="">Todos</option><option value="image">Imagens</option><option value="video">Vídeos</option>
          </Select>
        </div>

        {filtered.length === 0 && <p className="py-6 text-center text-[14px] text-muted-foreground">Nenhum criativo encontrado para esse filtro.</p>}

        {view === "grid" ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {page.rows.map((m) => {
              const i = sel.indexOf(m.id);
              return (
                <li key={m.id} className="relative">
                  <button type="button" onClick={() => toggle(m.id)} aria-pressed={i >= 0} className={cn("w-full overflow-hidden rounded-xl border border-border bg-background text-left transition", i >= 0 && "border-primary ring-2 ring-primary")}>
                    <Thumb m={m} className="aspect-square" />
                    <div className="truncate px-2 py-1.5 text-xs">{m.name}</div>
                  </button>
                  {i >= 0 && <span className="absolute left-2 top-2 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span>}
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="space-y-2">
            {page.rows.map((m) => {
              const i = sel.indexOf(m.id);
              return (
                <li key={m.id}>
                  <label className={cn("flex w-full cursor-pointer items-center gap-4 rounded-[14px] border border-border bg-background px-4 py-3.5 text-[14px] transition-colors hover:border-primary/50", i >= 0 && "border-primary bg-primary/10")}>
                    <input type="checkbox" checked={i >= 0} onChange={() => toggle(m.id)} aria-label={`Selecionar ${m.name}`} className="size-4 shrink-0 accent-primary" />
                    <Thumb m={m} className="size-12 shrink-0 overflow-hidden rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-medium">{m.name}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">{m.kind === "video" ? <Film className="size-3.5" /> : <ImageIcon className="size-3.5" />}{mediaLine(m)}</span>
                    </span>
                    {i >= 0 && <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">{i + 1}</span>}
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted-foreground">
          <span className="tabular-nums">Mostrando {filtered.length ? page.page * size + 1 : 0}-{Math.min((page.page + 1) * size, filtered.length)} de {filtered.length}</span>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2">Exibir:
              <Select aria-label="Itens por página" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPg(0); }} className={`${field} w-20`}>{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</Select>
            </label>
            <Button type="button" size="icon-sm" variant="outline" aria-label="Página anterior" disabled={page.page === 0} onClick={() => setPg(page.page - 1)}>‹</Button>
            <span className="tabular-nums">{page.page + 1} de {Math.max(1, page.pages)}</span>
            <Button type="button" size="icon-sm" variant="outline" aria-label="Próxima página" disabled={page.page >= page.pages - 1} onClick={() => setPg(page.page + 1)}>›</Button>
          </div>
        </div>
      </Section>

      {sel.length > 0 && (
        <Section title="Ordem e grupos" hint="Os grupos só valem quando o nível do criativo for “Grupos” (passo Campanha): criativos do mesmo grupo vão juntos no mesmo conjunto.">
          <ol className="space-y-1">
            {sel.map((id, i) => (
              <li key={id} className="flex items-center gap-2 text-[14px]">
                <span className="w-6 text-right text-muted-foreground">{i + 1}.</span>
                <span className="min-w-0 flex-1 truncate">{byId.get(id)?.name ?? id}</span>
                <label className="flex items-center gap-1 text-xs">Grupo
                  <input type="number" min={1} max={50} value={ui.groupOf[id] ?? 1} onChange={(e) => setUI({ groupOf: { ...ui.groupOf, [id]: Math.max(1, Math.round(Number(e.target.value) || 1)) } })} className={`${field} w-16`} />
                </label>
                <Button type="button" size="xs" variant="outline" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">↑</Button>
                <Button type="button" size="xs" variant="outline" disabled={i === sel.length - 1} onClick={() => move(i, 1)} aria-label="Descer">↓</Button>
                <Button type="button" size="xs" variant="ghost" onClick={() => toggle(id)}>Remover</Button>
              </li>
            ))}
          </ol>
        </Section>
      )}
    </div>
  );
}
