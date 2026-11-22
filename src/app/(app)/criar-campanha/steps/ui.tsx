"use client";
import { useEffect, useState } from "react";
import type { Found } from "../actions";

export const field = "h-8 rounded-lg border bg-background px-2 text-sm";
export const area = "min-h-20 w-full rounded-lg border bg-background px-2 py-1 text-sm";

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3 rounded-xl border p-4">
    <h2 className="font-medium">{title}</h2>
    {children}
  </section>
);

// número opcional: campo vazio vira undefined
export const num = (v: string): number | undefined => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

// busca com espera de 400 ms; mostra os resultados para escolher
export function Search({ placeholder, run, onPick }: { placeholder: string; run: (q: string) => Promise<{ ok: true; results: Found[] } | { ok: false; error: string }>; onPick: (f: Found) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Found[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); setErr(null); return; }
    let vivo = true;
    const t = setTimeout(async () => {
      const r = await run(q);
      if (!vivo) return;
      if (r.ok) { setRes(r.results); setErr(null); } else { setRes([]); setErr(r.error); }
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, run]);
  return (
    <div className="space-y-1">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className={`${field} w-full`} />
      {err && <p className="text-xs text-destructive">{err}</p>}
      {res.length > 0 && (
        <ul className="max-h-48 divide-y overflow-auto rounded-lg border text-sm">
          {res.map((f) => (
            <li key={f.key}>
              <button type="button" className="w-full px-2 py-1 text-left hover:bg-muted" onClick={() => { onPick(f); setQ(""); setRes([]); }}>
                {f.name} {f.detail && <span className="text-xs text-muted-foreground">· {f.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
