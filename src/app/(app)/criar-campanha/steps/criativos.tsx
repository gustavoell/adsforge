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
        icon={Images} hint="A ordem da seleção define a ordem dos anúncios."
        title={<>Escolha os criativos <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium tabular-nums text-primary">{sel.length}</span></>}
        right={<Button type="button" size="sm" variant="ghost" disabled={!sel.length} onClick={() => apply([])}>Remover seleção</Button>}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-2 size-4 text-muted-foreground" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPg(0); }} placeholder="Buscar por nome" aria-label="Buscar criativos" className={`${field} w-56 pl-8`} />
          </div>
          <select aria-label="Tipo" value={tipo} onChange={(e) => { setTipo(e.target.value as typeof tipo); setPg(0); }} className={field}>
            <option value="">Todos os tipos</option><option value="image">Imagens</option><option value="video">Vídeos</option>
          </select>
          <div className="ml-auto flex items-center gap-2">
            <Button type="button" size="icon-sm" variant={view === "grid" ? "secondary" : "ghost"} aria-label="Ver em grade" aria-pressed={view === "grid"} onClick={() => setView("grid")}><LayoutGrid /></Button>
            <Button type="button" size="icon-sm" variant={view === "list" ? "secondary" : "ghost"} aria-label="Ver em lista" aria-pressed={view === "list"} onClick={() => setView("list")}><List /></Button>
            <Uploader pasta={null} />
          </div>
        </div>

        {filtered.length === 0 && <p className="py-6 text-center text-[14px] text-muted-foreground">Nenhum criativo encontrado para esse filtro.</p>}

        {view === "grid" ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            {page.rows.map((m) => {
              const i = sel.indexOf(m.id);
              return (
                <li key={m.id} className="relative">
                  <button type="button" onClick={() => toggle(m.id)} aria-pressed={i >= 0} className={cn("w-full overflow-hidden rounded-xl border border-white/10 text-left transition", i >= 0 && "border-primary ring-2 ring-primary")}>
                    <Thumb m={m} className="aspect-square" />
                    <div className="truncate px-2 py-1.5 text-xs">{m.name}</div>
                  </button>
                  {i >= 0 && <span className="absolute left-2 top-2 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span>}
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="divide-y divide-white/8 rounded-xl border border-white/10">
            {page.rows.map((m) => {
              const i = sel.indexOf(m.id);
              return (
                <li key={m.id}>
                  <label className={cn("flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-[14px] transition-colors hover:bg-muted/40", i >= 0 && "bg-primary/10")}>
                    <input type="checkbox" checked={i >= 0} onChange={() => toggle(m.id)} aria-label={`Selecionar ${m.name}`} className="size-4 shrink-0 accent-primary" />
                    <Thumb m={m} className="size-10 shrink-0 overflow-hidden rounded-lg" />
                    <span className="min-w-0 flex-1"><span className="block truncate">{m.name}</span><span className="text-[11px] text-muted-foreground">{mediaLine(m)}</span></span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-[14px]">
          <label className="flex items-center gap-2 text-muted-foreground">Exibir
            <select aria-label="Itens por página" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPg(0); }} className={`${field} w-20`}>{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          {page.pages > 1 && (
            <div className="flex items-center gap-3">
              <Button type="button" size="xs" variant="outline" disabled={page.page === 0} onClick={() => setPg(page.page - 1)}>Anterior</Button>
              <span className="tabular-nums">{page.page + 1} / {page.pages}</span>
              <Button type="button" size="xs" variant="outline" disabled={page.page >= page.pages - 1} onClick={() => setPg(page.page + 1)}>Próxima</Button>
            </div>
          )}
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
