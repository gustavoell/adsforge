"use client";
import { Check, ChevronDown, ChevronRight, Copy, Filter, MoreHorizontal, Plus, RefreshCw, Search, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { filtrarCatalogos, type Catalogo } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import { AtualizadoHa } from "../pixels/atualizado-ha";
import { NovoCatalogo } from "./novo-catalogo";

type Perfil = { id: string; name: string };

export function CopiarId({ id }: { id: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button" title="Copiar ID" aria-label={`Copiar ID ${id}`}
      onClick={() => { void navigator.clipboard?.writeText(id); setOk(true); setTimeout(() => setOk(false), 1500); }}
      className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-subtle-foreground transition-colors hover:text-foreground"
    >
      {id}{ok ? <Check className="size-3" /> : <Copy className="size-3" />}
    </button>
  );
}

export function CatalogoView({ perfis, perfilId, bms, rows, avisos, atualizadoEm, podeCriar }: {
  perfis: Perfil[]; perfilId: string | null; bms: { id: string; name: string }[]; rows: Catalogo[]; avisos: string[]; atualizadoEm: string; podeCriar: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [bm, setBm] = useState("");
  const [novo, setNovo] = useState(false);
  const [semPixel, setSemPixel] = useState(false);
  const [agrupar, setAgrupar] = useState(false);
  const comPixels = rows.some((r) => r.pixels);
  // "Sem pixel" só vale quando a Meta devolveu os pixels (pixels vazio = nenhum conectado)
  const lista = useMemo(() => filtrarCatalogos(rows, q, bm).filter((c) => !semPixel || c.pixels?.length === 0), [rows, q, bm, semPixel]);
  const grupos = useMemo<[string | null, Catalogo[]][]>(() => {
    if (!agrupar) return [[null, lista]];
    const m = new Map<string, Catalogo[]>();
    for (const c of lista) m.set(c.bmName, [...(m.get(c.bmName) ?? []), c]);
    return [...m].sort((x, y) => x[0].localeCompare(y[0]));
  }, [lista, agrupar]);
  const perfil = perfis.find((p) => p.id === perfilId);
  const cols = comPixels ? "grid-cols-[minmax(0,2fr)_minmax(0,1fr)_100px_minmax(0,1fr)_56px]" : "grid-cols-[minmax(0,2fr)_minmax(0,1fr)_100px_56px]";

  if (!perfil) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6">
        <h1 className="sr-only">Catálogo</h1>
        <EmptyState icon={ShoppingBag} title="Nenhum perfil conectado" text="Conecte um perfil do Facebook para listar e criar catálogos." action={<Link href="/conexoes" className={buttonVariants()}>Ir para Perfis</Link>} />
      </section>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="relative flex h-8 items-center gap-2 rounded-[8px] border border-input bg-secondary pl-1.5 pr-2 text-[14px]">
          <span className="grid size-5 place-items-center rounded-full bg-primary/30 text-[11px] font-semibold">{perfil.name.slice(0, 1).toUpperCase()}</span>
          <span className="text-muted-foreground">Perfil:</span>
          <select
            aria-label="Perfil" value={perfil.id} disabled={pending}
            onChange={(e) => start(() => router.push(`/catalogo?perfil=${e.target.value}`))}
            className="h-7 max-w-56 cursor-pointer appearance-none truncate bg-transparent pr-5 font-medium outline-none"
          >
            {perfis.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 size-4 text-muted-foreground" />
        </label>
        <div className="flex items-center gap-2">
          <AtualizadoHa iso={atualizadoEm} />
          <Button variant="outline" size="icon" className="size-8" aria-label="Atualizar" title="Atualizar" disabled={pending} onClick={() => start(() => router.refresh())}>
            <RefreshCw className={cn(pending && "animate-spin")} />
          </Button>
          {podeCriar && <Button className="h-8" onClick={() => setNovo(true)} disabled={!bms.length}><Plus /> Novo catálogo</Button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-[260px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Catálogo ou ID" aria-label="Buscar catálogo" className={cn(selectClass, "h-8 w-full pl-9")} />
        </label>
        <select aria-label="BM" className={cn(selectClass, "h-8 w-[200px]")} value={bm} onChange={(e) => setBm(e.target.value)}>
          <option value="">Todas as BMs</option>
          {bms.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <Button variant={semPixel ? "default" : "outline"} className="h-8" aria-pressed={semPixel} disabled={!comPixels} onClick={() => setSemPixel((v) => !v)}>Sem pixel</Button>
        <Button variant={agrupar ? "default" : "outline"} className="h-8" aria-pressed={agrupar} onClick={() => setAgrupar((v) => !v)}>Agrupar por BM</Button>
        <span className="ml-auto text-[12px] text-muted-foreground">{lista.length} {lista.length === 1 ? "catálogo" : "catálogos"}</span>
      </div>

      {avisos.length > 0 && (
        <div role="status" className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">
          {avisos.map((a) => <p key={a}>{a}</p>)}
        </div>
      )}

      <section>
        <h1 className="sr-only">Catálogo</h1>
        <div className={cn("grid gap-4 border-b border-border px-3 py-2.5 text-[12px] font-medium", cols)}>
          {["Catálogo", "BM", "Produtos", ...(comPixels ? ["Pixels"] : [])].map((h) => <span key={h} className="flex items-center gap-1.5">{h}<Filter className="size-3 text-muted-foreground" /></span>)}
          <span />
        </div>
        {grupos.map(([bmNome, itens]) => (
          <div key={bmNome ?? "todos"}>
            {bmNome !== null && <p className="px-3 pb-1 pt-4 text-[12px] font-semibold text-muted-foreground">{bmNome} · {itens.length}</p>}
            {itens.map((c) => (
              <div key={c.id} className={cn("grid items-center gap-4 border-b border-border px-3 py-3", cols)}>
                <span className="min-w-0 space-y-1">
                  <span className="block truncate text-[14px] font-semibold">{c.name}</span>
                  <CopiarId id={c.id} />
                </span>
                <span className="truncate text-[13px] text-muted-foreground">{c.bmName}</span>
                <span className="text-[13px] tabular-nums">{c.products === null ? "—" : `${c.products.toLocaleString("pt-BR")} ${c.products === 1 ? "produto" : "produtos"}`}</span>
                {comPixels && (
                  <span className="flex min-w-0 flex-wrap gap-1">
                    {c.pixels?.length
                      ? c.pixels.map((p) => <span key={p.id} title={`${p.name} (${p.id})`} className="max-w-full truncate rounded-full bg-muted px-2 py-0.5 text-[12px]">{p.name}</span>)
                      : <span className="text-[13px] text-muted-foreground">Sem pixel</span>}
                  </span>
                )}
                <span className="flex items-center justify-end gap-1 text-muted-foreground">
                  <button type="button" title="Copiar ID" aria-label={`Copiar ID ${c.id}`} onClick={() => void navigator.clipboard?.writeText(c.id)} className="grid size-6 place-items-center rounded-md hover:bg-muted hover:text-foreground"><MoreHorizontal className="size-4" /></button>
                  <ChevronRight aria-hidden className="size-4" />
                </span>
              </div>
            ))}
          </div>
        ))}
        {!lista.length && (
          <div className="p-6">
            <EmptyState icon={ShoppingBag} title={rows.length ? "Nada encontrado" : "Nenhum catálogo"} text={rows.length ? "Ajuste a busca ou os filtros." : "As BMs deste perfil ainda não têm catálogos (ou o perfil não tem permissão para vê-los)."} />
          </div>
        )}
      </section>

      {podeCriar && <NovoCatalogo open={novo} onClose={() => setNovo(false)} perfil={perfil} bms={bms} onCriado={() => router.refresh()} />}
    </div>
  );
}
