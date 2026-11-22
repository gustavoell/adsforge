"use client";

import Link from "next/link";
import { useState } from "react";
import { Play, Search } from "lucide-react";
import { OnboardingVideo } from "@/components/onboarding-video";
import { artigosDoTema, norm, temas } from "../ajuda/conteudo";

export function TutoriaisView() {
  const [q, setQ] = useState("");
  const termo = norm(q.trim());
  const secoes = temas
    .map((t, i) => ({ t, n: i + 1, videos: artigosDoTema(t.id).filter((a) => !termo || norm(a.titulo).includes(termo)) }))
    .filter((s) => s.videos.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <label className="flex h-9 w-64 items-center gap-2 rounded-lg border border-border bg-secondary px-3">
          <Search className="h-4 w-4 text-subtle-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar tutoriais" className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground" />
        </label>
      </div>
      {!termo && <OnboardingVideo className="mx-auto max-w-4xl" />}
      {secoes.length === 0 && <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">Nenhum tutorial encontrado.</p>}
      {secoes.map(({ t, n, videos }) => (
        <section key={t.id} className="overflow-hidden rounded-2xl border border-border bg-card">
          <header className="flex items-center gap-4 border-b border-border px-5 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">{n}</span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">{t.titulo}</h3>
              <p className="text-xs text-muted-foreground">{t.sub}</p>
            </div>
            <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">{videos.length} vídeos</span>
            <button type="button" disabled title="Em breve" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 text-xs font-medium opacity-50">
              <Play className="h-3.5 w-3.5" />Assistir playlist
            </button>
          </header>
          <div className="grid gap-5 p-5 md:grid-cols-2 xl:grid-cols-3">
            {videos.map((a) => (
              <Link key={a.slug} href={`/tutoriais/${a.slug}`} className="group block">
                <div className="relative flex aspect-video items-center justify-center rounded-xl border border-border bg-gradient-to-br from-muted to-background">
                  <t.icon className="h-10 w-10 text-primary/40 group-hover:text-primary/70" />
                  <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-muted-foreground">Em breve</span>
                </div>
                <p className="mt-2 text-sm font-medium group-hover:text-primary">{a.titulo}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
