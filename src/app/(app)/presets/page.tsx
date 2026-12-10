import type { Metadata } from "next";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import type { Preset } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { deletePreset, savePreset } from "./actions";
import { PresetForm } from "./preset-form";

export const metadata: Metadata = { title: "Presets" };

const tabs = [
  ["naming", "Nomes"],
  ["text", "Textos"],
  ["targeting", "Segmentação"],
  ["campaign", "Campanha"],
] as const;

export default async function PresetsPage({ searchParams }: { searchParams: Promise<{ aba?: string; erro?: string }> }) {
  await connection(); // per-request data
  const me = await requireMember();
  const canEdit = me.role !== "visualizador";
  const { aba: tab, erro: error } = await searchParams;
  const kind = (tabs.find(([k]) => k === tab)?.[0] ?? "naming") as Preset["kind"];
  const sb = await createClient();
  const { data } = await sb.from("presets").select("id,kind,name,data,created_by").eq("kind", kind).order("name");
  const presets = (data ?? []) as Preset[];

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Presets</h1>
      <div className="flex flex-wrap gap-2">
        {tabs.map(([k, label]) => (
          <a key={k} href={`/presets?aba=${k}`} className={`rounded-full border px-3 py-1 text-sm ${k === kind ? "bg-primary text-primary-foreground" : ""}`}>{label}</a>
        ))}
      </div>
      {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {canEdit && (
        <details className="rounded-xl border p-3">
          <summary className="cursor-pointer text-sm font-medium">Novo preset</summary>
          <div className="pt-3"><PresetForm kind={kind} action={savePreset} /></div>
        </details>
      )}
      <ul className="space-y-2">
        {presets.map((p) => (
          <li key={p.id} className="rounded-xl border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{p.name}</span>
              {canEdit && (
                <form action={deletePreset}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="kind" value={kind} />
                  <Button type="submit" variant="destructive" size="sm">Excluir</Button>
                </form>
              )}
            </div>
            {canEdit ? (
              <details className="pt-2">
                <summary className="cursor-pointer text-sm text-muted-foreground">Editar</summary>
                <div className="pt-2"><PresetForm kind={kind} preset={p} action={savePreset} /></div>
              </details>
            ) : (
              <pre className="overflow-x-auto pt-2 text-xs text-muted-foreground">{JSON.stringify(p.data, null, 2)}</pre>
            )}
          </li>
        ))}
        {!presets.length && <li className="text-sm text-muted-foreground">Nenhum preset nesta aba.</li>}
      </ul>
    </div>
  );
}
