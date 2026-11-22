"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { artigos, artigosDoTema, norm, temas } from "./conteudo";

const atalhos = ["Conexão", "Fila", "Criar campanha", "Presets", "Equipe"];

export function AjudaBusca() {
  const [q, setQ] = useState("");
  const termo = norm(q.trim());
  const achados = termo ? artigos.filter((a) => norm(`${a.titulo} ${a.body.join(" ")}`).includes(termo)) : [];

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-8">
        <div className="pointer-events-none absolute right-0 top-10 h-px w-1/3 bg-gradient-to-l from-primary/60 to-transparent" />
        <div className="pointer-events-none absolute bottom-6 right-0 h-px w-1/4 bg-gradient-to-l from-sky-400/50 to-transparent" />
        <p className="text-[11px] font-medium uppercase tracking-[0.25em] text-subtle-foreground">Central de ajuda</p>
        <h2 className="mt-3 text-4xl font-bold">
          Como podemos <span className="bg-brand bg-clip-text text-transparent">ajudar</span>?
        </h2>
        <label className="mt-6 flex h-12 items-center gap-3 rounded-xl border border-primary/70 bg-secondary px-4 focus-within:ring-2 focus-within:ring-primary/40">
          <Search className="h-4 w-4 text-primary" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar artigos por tema, recurso ou passo a passo" className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground" />
        </label>
        <div className="mt-4 flex flex-wrap gap-2">
          {atalhos.map((a) => (
            <button key={a} type="button" onClick={() => setQ(a)} className="rounded-full border border-border bg-secondary px-3 py-1 text-xs text-muted-foreground hover:text-foreground">
              {a}
            </button>
          ))}
        </div>
      </div>

      {termo ? (
        <section>
          <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.2em] text-subtle-foreground">{achados.length} resultado(s)</p>
          {achados.length === 0 ? (
            <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">Nenhum artigo encontrado para &ldquo;{q}&rdquo;.</p>
          ) : (
            <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
              {achados.map((a) => (
                <li key={a.slug}>
                  <Link href={`/ajuda/${a.slug}`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-secondary">
                    <span>{a.titulo}</span>
                    <ArrowRight className="h-4 w-4 text-subtle-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section>
          <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.2em] text-subtle-foreground">Temas</p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {temas.map((t) => {
              const lista = artigosDoTema(t.id);
              return (
                <div key={t.id} className="flex flex-col rounded-2xl border border-border bg-card p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary"><t.icon className="h-4 w-4" /></span>
                    <div>
                      <h3 className="text-sm font-semibold leading-tight">{t.titulo}</h3>
                      <p className="mt-1 text-[10px] font-medium uppercase tracking-widest text-subtle-foreground">{lista.length} artigos</p>
                    </div>
                  </div>
                  <ul className="mt-4 flex-1 space-y-2">
                    {lista.slice(0, 3).map((a) => (
                      <li key={a.slug}>
                        <Link href={`/ajuda/${a.slug}`} className="text-xs text-muted-foreground hover:text-foreground">{a.titulo}</Link>
                      </li>
                    ))}
                  </ul>
                  <Link href={`/ajuda/${lista[0].slug}`} className="mt-4 text-xs font-medium text-primary hover:underline">Ver todos</Link>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
