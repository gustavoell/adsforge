"use client";
import { ChevronUp, Clock, Pencil, Plus, RefreshCw, Target, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { DataTable, type Column } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { defaultTForm, type Geo, type TForm } from "@/lib/bulk/plan";
import { paraForm, parseGeoKey, PLATFORMS, resumo } from "@/lib/publicos";
import { searchGeo, searchInterests, type Found } from "../criar-campanha/actions";
import { excluirPublico, salvarPublico } from "./actions";

export type PublicoRow = { id: string; name: string; data: Record<string, unknown>; createdAt: string | null };

const field = "h-9 w-full rounded-lg border border-white/8 bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const quando = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");
const Chip = ({ children, onRemove }: { children: React.ReactNode; onRemove: () => void }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs">{children}<button type="button" aria-label="Remover" onClick={onRemove} className="text-muted-foreground hover:text-foreground">×</button></span>
);

export function PublicosView({ rows, canWrite, buscaConta }: { rows: PublicoRow[]; canWrite: boolean; buscaConta: string | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState<PublicoRow | "novo" | null>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const ultimo = rows.filter((r) => r.createdAt).sort((a, b) => b.createdAt!.localeCompare(a.createdAt!))[0];

  const colunas: Column<PublicoRow>[] = [
    { id: "nome", header: "Nome", sortable: true, sortValue: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
    { id: "paises", header: "Países", sortable: true, sortValue: (r) => resumo(r.data).locais, cell: (r) => resumo(r.data).locais },
    { id: "idade", header: "Idade", sortable: true, sortValue: (r) => paraForm(r.data).ageMin, cell: (r) => resumo(r.data).idade },
    { id: "genero", header: "Gênero", sortable: true, sortValue: (r) => resumo(r.data).genero, cell: (r) => resumo(r.data).genero },
    { id: "interesses", header: "Interesses", sortable: true, sortValue: (r) => resumo(r.data).interesses, cell: (r) => resumo(r.data).interesses },
    { id: "posicionamentos", header: "Posicionamentos", defaultVisible: false, cell: (r) => resumo(r.data).posicionamentos },
    { id: "advantage", header: "Advantage+", defaultVisible: false, cell: (r) => (resumo(r.data).advantage ? "Sim" : "Não") },
    { id: "criado", header: "Criado em", sortable: true, sortValue: (r) => r.createdAt, cell: (r) => quando(r.createdAt) },
    ...(canWrite ? [{
      id: "acoes", header: "Ações",
      cell: (r: PublicoRow) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={`Editar ${r.name}`} title="Editar" onClick={() => setEditing(r)}><Pencil /></Button>
          <Button
            variant="ghost" size="icon-sm" aria-label={`Excluir ${r.name}`} title="Excluir" disabled={pending}
            onClick={() => {
              if (!window.confirm(`Excluir o público “${r.name}”? Isso não pode ser desfeito.`)) return;
              start(async () => { const x = await excluirPublico(r.id); setMsg(x.ok ? null : x.error); router.refresh(); });
            }}
          ><Trash2 /></Button>
        </div>
      ),
    } satisfies Column<PublicoRow>] : []),
  ];

  const kpis = [
    { label: "Total de públicos", value: String(rows.length), icon: Users, cor: "bg-primary/15 text-primary" },
    { label: "Mais utilizado", value: ultimo?.name ?? "-", icon: Target, cor: "bg-emerald-500/15 text-emerald-400" }, // sem dado de uso: usa o mais recente
    { label: "Último criado", value: ultimo?.name ?? "-", icon: Clock, cor: "bg-primary/15 text-primary" },
  ];
  return (
    <div className="space-y-4">
      <h1 className="sr-only">Públicos</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{rows.length} {rows.length === 1 ? "público salvo" : "públicos salvos"}</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => router.refresh()}><RefreshCw /> Atualizar</Button>
          {canWrite && <Button onClick={() => setEditing("novo")}><Plus /> Criar público</Button>}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {kpis.map((k) => (
          <div key={k.label} className="flex items-center gap-4 rounded-2xl border border-border bg-card p-5">
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-[10px] ${k.cor}`}><k.icon className="size-[18px]" /></span>
            <div className="min-w-0">
              <div className="text-[14px] text-muted-foreground">{k.label}</div>
              <div className="truncate text-2xl leading-8 font-bold">{k.value}</div>
            </div>
          </div>
        ))}
      </div>
      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="font-semibold">Meus públicos</h2>
        <p className="mb-4 text-sm text-muted-foreground">Públicos salvos para reutilizar nas campanhas.</p>
        {msg && <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{msg}</p>}
        {rows.length ? (
          <DataTable id="publicos" columns={colunas} rows={rows} rowKey={(r) => r.id} empty="Nenhum público encontrado." />
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 py-20 text-center">
            <Users className="mb-2 size-12 text-muted-foreground" strokeWidth={1.25} />
            <p className="text-lg font-semibold">Nenhum público criado</p>
            <p className="max-w-sm text-sm text-muted-foreground">Crie públicos salvos para reutilizar a segmentação nas suas campanhas.</p>
            {canWrite && <Button className="mt-3" onClick={() => setEditing("novo")}><Plus /> Criar primeiro público</Button>}
          </div>
        )}
      </section>
      {editing && <PublicoModal key={editing === "novo" ? "novo" : editing.id} row={editing === "novo" ? null : editing} buscaConta={buscaConta} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} />}
    </div>
  );
}

function PublicoModal({ row, buscaConta, onClose, onSaved }: { row: PublicoRow | null; buscaConta: string | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(row?.name ?? "");
  const [f, setF] = useState<TForm>(row ? paraForm(row.data) : defaultTForm);
  const [manual, setManual] = useState(f.platforms.length > 0);
  const [qGeo, setQGeo] = useState("");
  const [qInt, setQInt] = useState("");
  const [achados, setAchados] = useState<{ de: "geo" | "int"; list: Found[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const set = (p: Partial<TForm>) => setF({ ...f, ...p });

  const buscar = (de: "geo" | "int") => start(async () => {
    setError(null);
    const q = de === "geo" ? qGeo : qInt;
    const r = await (de === "geo" ? searchGeo : searchInterests)(buscaConta!, q);
    if (r.ok) setAchados({ de, list: r.results }); else setError(r.error);
  });
  const addGeo = (g: Geo) => { if (!f.geo.some((x) => x.type === g.type && x.key === g.key)) set({ geo: [...f.geo, g] }); };
  const addCodigos = () => { // sem conta para buscar: códigos de país (ISO), ex.: BR, US
    const novos = qGeo.split(/[\s,;]+/).map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)).map((c) => ({ type: "country" as const, key: c, name: c }));
    if (!novos.length) return setError("Use códigos de país com duas letras, como BR ou US.");
    setError(null);
    set({ geo: [...f.geo, ...novos.filter((n) => !f.geo.some((x) => x.type === "country" && x.key === n.key))] });
    setQGeo("");
  };
  const salvar = () => start(async () => {
    setError(null);
    const r = await salvarPublico({ id: row?.id, name, form: { ...f, platforms: manual ? f.platforms : [] } });
    if (r.ok) onSaved(); else setError(r.error);
  });
  const enter = (fn: () => void) => (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); fn(); } };

  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [busy, onClose]);
  const faixa = f.ageRange ?? [f.ageMin, f.ageMax];
  const sec = (title: string, children: React.ReactNode) => (
    <details open className="group rounded-xl border border-white/8 bg-muted/20">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold">{title}<ChevronUp className="size-4 text-muted-foreground transition-transform group-not-open:rotate-180" /></summary>
      <div className="space-y-4 px-4 pb-4">{children}</div>
    </details>
  );
  const box = "space-y-1.5 rounded-lg border border-white/8 bg-background/40 p-3 text-sm";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div role="dialog" aria-modal="true" aria-label={row ? "Editar público" : "Criar público"} className="relative flex max-h-[90vh] w-full max-w-[1100px] overflow-hidden rounded-2xl border border-white/10 bg-card shadow-2xl max-md:flex-col max-md:overflow-y-auto">
        <div className="flex shrink-0 flex-col gap-4 border-r border-white/8 bg-muted/20 p-6 md:w-[300px]">
          <div>
            <span className="mb-3 flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary"><Users className="size-[18px]" /></span>
            <h2 className="text-lg font-semibold">{row ? "Editar público" : "Criar público"}</h2>
            <p className="text-sm text-muted-foreground">Configure um público para reutilizar nas campanhas.</p>
          </div>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Nome *</span>
            <input data-autofocus autoFocus className={field} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Digite aqui" />
          </label>
          {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <div className="mt-auto space-y-2 pt-4">
            <Button className="w-full" onClick={salvar} disabled={busy}>{busy ? "Aguarde..." : row ? "Salvar público" : "Criar público"}</Button>
            <Button variant="outline" className="w-full" onClick={onClose} disabled={busy}>Cancelar</Button>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-4 overflow-y-auto p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 font-semibold"><Target className="size-4 text-primary" /> Público-alvo</h3>
              <p className="text-xs text-muted-foreground">Com Advantage+, a Meta amplia a segmentação quando achar vantajoso.</p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input type="checkbox" role="switch" className="peer sr-only" checked={f.advantage} onChange={(e) => set({ advantage: e.target.checked })} />
              <span className="relative h-5 w-9 rounded-full bg-white/15 transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-4 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50" />
              Advantage+
            </label>
          </div>

          {sec("Controles", <>
            <div className={box}>
              <span className="font-medium">Localizações</span>
              <div className="flex gap-2">
                <input aria-label="Buscar local" className={field} value={qGeo} onChange={(e) => setQGeo(e.target.value)} onKeyDown={enter(() => (buscaConta ? buscar("geo") : addCodigos()))} placeholder={buscaConta ? "Buscar país, região ou cidade" : "Códigos de país: BR, US"} />
                <Button type="button" variant="outline" disabled={busy} onClick={() => (buscaConta ? buscar("geo") : addCodigos())}>{buscaConta ? "Buscar" : "Adicionar"}</Button>
              </div>
              {buscaConta && achados?.de === "geo" && (
                <ul className="max-h-36 overflow-y-auto rounded-lg border border-white/8">
                  {achados.list.map((g) => { const k = parseGeoKey(g.key); return k && (
                    <li key={g.key}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-muted" onClick={() => addGeo({ ...k, name: g.name, ...(g.country ? { country: g.country } : {}) })}>{g.name} <span className="text-xs text-muted-foreground">{g.detail}</span></button></li>
                  ); })}
                  {!achados.list.length && <li className="px-3 py-1.5 text-muted-foreground">Nada encontrado.</li>}
                </ul>
              )}
              <div className="flex flex-wrap gap-1.5">{f.geo.map((g) => <Chip key={`${g.type}:${g.key}`} onRemove={() => set({ geo: f.geo.filter((x) => x !== g) })}>{g.name}</Chip>)}</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={box}><span className="font-medium">Idade mínima</span>
                <input type="number" min={13} max={65} className={field} value={f.ageMin} onChange={(e) => set({ ageMin: Number(e.target.value) })} /></label>
              <label className={box}><span className="font-medium">Idade máxima</span>
                <input type="number" min={13} max={65} className={field} value={f.ageMax} onChange={(e) => set({ ageMax: Number(e.target.value) })} /></label>
            </div>
            <fieldset className={box}>
              <legend className="px-1 font-medium">Posicionamentos</legend>
              <label className="flex items-center gap-2"><input type="radio" name="pos" checked={!manual} onChange={() => setManual(false)} /> Automáticos (recomendado)</label>
              <label className="flex items-center gap-2"><input type="radio" name="pos" checked={manual} onChange={() => { setManual(true); if (!f.platforms.length) set({ platforms: ["facebook", "instagram"] }); }} /> Escolher manualmente</label>
              {manual && (
                <div className="flex flex-wrap gap-3 pl-6">
                  {Object.entries(PLATFORMS).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-1.5">
                      <input type="checkbox" checked={f.platforms.includes(k)} onChange={() => set({ platforms: f.platforms.includes(k) ? f.platforms.filter((p) => p !== k) : [...f.platforms, k] })} /> {label}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          </>)}

          {sec("Sugestões de público", <>
            <div className={box}>
              <span className="font-medium">Faixa etária sugerida</span>
              <div className="flex items-center gap-2">
                <input type="number" aria-label="Idade sugerida mínima" min={13} max={65} disabled={!f.advantage} className={field} value={faixa[0]} onChange={(e) => set({ ageRange: [Number(e.target.value), faixa[1]] })} />
                <span>–</span>
                <input type="number" aria-label="Idade sugerida máxima" min={13} max={65} disabled={!f.advantage} className={field} value={faixa[1]} onChange={(e) => set({ ageRange: [faixa[0], Number(e.target.value)] })} />
              </div>
              {!f.advantage && <p className="text-xs text-muted-foreground">Ative o Advantage+ para usar a faixa sugerida.</p>}
            </div>
            <div className={box}>
              <span className="font-medium">Gênero</span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1">
                {([["all", "Todos"], ["1", "Masculino"], ["2", "Feminino"]] as const).map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={f.gender === v} onClick={() => set({ gender: v })} className={`h-8 rounded-md text-sm transition-colors ${f.gender === v ? "bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
                ))}
              </div>
            </div>
            <div className={box}>
              <span className="font-medium">Interesses</span>
              {buscaConta ? (
                <>
                  <div className="flex gap-2">
                    <input aria-label="Buscar interesse" className={field} value={qInt} onChange={(e) => setQInt(e.target.value)} onKeyDown={enter(() => buscar("int"))} placeholder="Buscar interesse" />
                    <Button type="button" variant="outline" disabled={busy} onClick={() => buscar("int")}>Buscar</Button>
                  </div>
                  {achados?.de === "int" && (
                    <ul className="max-h-36 overflow-y-auto rounded-lg border border-white/8">
                      {achados.list.map((i) => (
                        <li key={i.key}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-muted" onClick={() => !f.interests.some((x) => x.id === i.key) && set({ interests: [...f.interests, { id: i.key, name: i.name }] })}>{i.name} <span className="text-xs text-muted-foreground">{i.detail}</span></button></li>
                      ))}
                      {!achados.list.length && <li className="px-3 py-1.5 text-muted-foreground">Nada encontrado.</li>}
                    </ul>
                  )}
                </>
              ) : <p className="text-xs text-muted-foreground">Para buscar interesses é preciso ter uma conta conectada em que você possa agir.</p>}
              <div className="flex flex-wrap gap-1.5">{f.interests.map((i) => <Chip key={i.id} onRemove={() => set({ interests: f.interests.filter((x) => x !== i) })}>{i.name}</Chip>)}</div>
            </div>
          </>)}
        </div>
      </div>
    </div>
  );
}
