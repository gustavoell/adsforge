"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { renderName, unknownVars, type NameVars } from "@/lib/naming";
import type { Preset } from "@/lib/db-types";
import type { NamingPreset, TextPreset } from "@/lib/presets";

const field = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
const exemplo: NameVars = { conta: "Loja 1", data: new Date(), n: 1, campanha_n: 1, conjunto_n: 1, anuncio_n: 1, criativo: "video01", objetivo: "vendas", pais: "BR" };
const linhas = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

export function PresetForm({ kind, preset, action }: { kind: Preset["kind"]; preset?: Preset; action: (fd: FormData) => Promise<void> }) {
  const d = (preset?.data ?? {}) as Record<string, unknown>;
  const [naming, setNaming] = useState<NamingPreset>({ campaign: "", adset: "", ad: "", ...(d as Partial<NamingPreset>) });
  const t = d as Partial<TextPreset>;
  const [text, setText] = useState({
    primaryTexts: (t.primaryTexts ?? []).join("\n"),
    headlines: (t.headlines ?? []).join("\n"),
    descriptions: (t.descriptions ?? []).join("\n"),
    url: t.url ?? "",
    displayLink: t.displayLink ?? "",
    cta: t.cta ?? "LEARN_MORE",
  });
  const [raw, setRaw] = useState(preset ? JSON.stringify(d, null, 2) : "{}");

  const data =
    kind === "naming" ? JSON.stringify(naming)
    : kind === "text" ? JSON.stringify({ primaryTexts: linhas(text.primaryTexts), headlines: linhas(text.headlines), descriptions: linhas(text.descriptions), url: text.url, ...(text.displayLink ? { displayLink: text.displayLink } : {}), cta: text.cta })
    : raw;

  return (
    <form action={action} className="space-y-2 rounded-xl border p-4">
      {preset && <input type="hidden" name="id" value={preset.id} />}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="data" value={data} />
      <input name="name" required defaultValue={preset?.name} placeholder="Nome do preset" className={field} />
      {kind === "naming" &&
        (["campaign", "adset", "ad"] as const).map((k) => {
          const bad = unknownVars(naming[k]);
          return (
            <div key={k} className="space-y-1">
              <input value={naming[k]} onChange={(e) => setNaming({ ...naming, [k]: e.target.value })} placeholder={`Modelo ${k === "campaign" ? "da campanha" : k === "adset" ? "do conjunto" : "do anúncio"}, ex.: {conta} | {data} | C{campanha_n}`} className={field} />
              <p className="text-xs text-muted-foreground">
                Prévia: {renderName(naming[k], exemplo).name || "—"}
                {bad.length > 0 && <span className="text-destructive"> · variável desconhecida: {bad.map((v) => `{${v}}`).join(", ")}</span>}
              </p>
            </div>
          );
        })}
      {kind === "text" && (
        <>
          <textarea value={text.primaryTexts} onChange={(e) => setText({ ...text, primaryTexts: e.target.value })} placeholder="Textos principais (um por linha)" rows={3} className={field} />
          <textarea value={text.headlines} onChange={(e) => setText({ ...text, headlines: e.target.value })} placeholder="Títulos (um por linha)" rows={2} className={field} />
          <textarea value={text.descriptions} onChange={(e) => setText({ ...text, descriptions: e.target.value })} placeholder="Descrições (uma por linha)" rows={2} className={field} />
          <input value={text.url} onChange={(e) => setText({ ...text, url: e.target.value })} placeholder="URL de destino (https://...)" className={field} />
          <input value={text.displayLink} onChange={(e) => setText({ ...text, displayLink: e.target.value })} placeholder="Link de exibição (opcional)" className={field} />
          <input value={text.cta} onChange={(e) => setText({ ...text, cta: e.target.value })} placeholder="CTA, ex.: LEARN_MORE" className={field} />
        </>
      )}
      {(kind === "targeting" || kind === "campaign") && (
        <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={8} spellCheck={false} className={`${field} font-mono`} placeholder={kind === "targeting" ? "Bloco targeting da Meta (JSON)" : "Configuração da campanha (JSON)"} />
      )}
      <Button type="submit">{preset ? "Salvar alterações" : "Criar preset"}</Button>
    </form>
  );
}
