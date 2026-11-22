"use client";
import { Check, Copy, Plus, RefreshCw, Search, ShoppingBag, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { filtrarCatalogos, type Catalogo } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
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
  const lista = useMemo(() => filtrarCatalogos(rows, q, bm), [rows, q, bm]);
  const comPixels = rows.some((r) => r.pixels);
  const perfil = perfis.find((p) => p.id === perfilId);
  const cols = comPixels ? "grid-cols-[minmax(0,2fr)_minmax(0,1fr)_100px_minmax(0,1fr)]" : "grid-cols-[minmax(0,2fr)_minmax(0,1fr)_100px]";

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
        <label className="flex h-9 items-center gap-2 rounded-full border border-input bg-secondary pl-3 pr-1 text-[14px]">
          <UserRound className="size-4 text-muted-foreground" />
          <span className="text-muted-foreground">Perfil:</span>
          <select
            aria-label="Perfil" value={perfil.id} disabled={pending}
            onChange={(e) => start(() => router.push(`/catalogo?perfil=${e.target.value}`))}
            className="h-8 max-w-56 truncate rounded-full bg-transparent pr-2 font-medium outline-none"
          >
            {perfis.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-muted-foreground" suppressHydrationWarning>
            Atualizado às {new Date(atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </span>
          <Button variant="outline" size="icon" aria-label="Atualizar" title="Atualizar" disabled={pending} onClick={() => start(() => router.refresh())}>
            <RefreshCw className={cn(pending && "animate-spin")} />
          </Button>
          {podeCriar && <Button onClick={() => setNovo(true)} disabled={!bms.length}><Plus /> Novo catálogo</Button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-60 flex-1 sm:max-w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Catálogo ou ID" aria-label="Buscar catálogo" className={cn(selectClass, "w-full pl-9")} />
        </label>
        <select aria-label="BM" className={selectClass} value={bm} onChange={(e) => setBm(e.target.value)}>
          <option value="">Todas as BMs</option>
          {bms.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <span className="ml-auto text-[12px] text-muted-foreground">{lista.length} {lista.length === 1 ? "catálogo" : "catálogos"}</span>
      </div>

      {avisos.length > 0 && (
        <div role="status" className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">
          {avisos.map((a) => <p key={a}>{a}</p>)}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <h1 className="sr-only">Catálogo</h1>
        <div className={cn("grid gap-4 border-b border-border px-5 py-2.5 text-[12px] font-medium text-muted-foreground", cols)}>
          <span>Catálogo</span><span>BM</span><span>Produtos</span>{comPixels && <span>Pixels</span>}
        </div>
        {lista.map((c) => (
          <div key={c.id} className={cn("grid items-center gap-4 border-b border-border px-5 py-3 last:border-0", cols)}>
            <span className="min-w-0 space-y-1">
              <span className="block truncate text-[14px] font-semibold">{c.name}</span>
              <CopiarId id={c.id} />
            </span>
            <span className="truncate text-[13px] text-muted-foreground">{c.bmName}</span>
            <span className="text-[13px] tabular-nums">{c.products === null ? "—" : `${c.products.toLocaleString("pt-BR")} ${c.products === 1 ? "produto" : "produtos"}`}</span>
            {comPixels && (
              <span className="min-w-0 truncate text-[13px] text-muted-foreground" title={c.pixels?.map((p) => `${p.name} (${p.id})`).join(", ")}>
                {c.pixels?.length ? c.pixels.map((p) => p.name).join(", ") : "Sem pixel"}
              </span>
            )}
          </div>
        ))}
        {!lista.length && (
          <div className="p-6">
            <EmptyState icon={ShoppingBag} title={rows.length ? "Nada encontrado" : "Nenhum catálogo"} text={rows.length ? "Ajuste a busca ou o filtro de BM." : "As BMs deste perfil ainda não têm catálogos (ou o perfil não tem permissão para vê-los)."} />
          </div>
        )}
      </section>

      {podeCriar && <NovoCatalogo open={novo} onClose={() => setNovo(false)} perfil={perfil} bms={bms} onCriado={() => router.refresh()} />}
    </div>
  );
}
