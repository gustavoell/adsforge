"use client";
import { Button } from "@/components/ui/button";
import { Uploader } from "../../midia/uploader";
import type { StepProps } from "../types";
import { field, Section } from "./ui";

export function Criativos({ cfg, set, ui, setUI, lk }: StepProps) {
  const sel = cfg.creatives ?? [];
  const byId = new Map(lk.media.map((m) => [m.id, m]));
  const apply = (creatives: string[]) => set({ creatives });
  const toggle = (id: string) => apply(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const move = (i: number, d: number) => {
    const next = [...sel];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    apply(next);
  };
  const setGroup = (id: string, g: number) => {
    setUI({ groupOf: { ...ui.groupOf, [id]: g } });
  };

  return (
    <div className="space-y-4">
      <Section title="Enviar arquivos">
        <Uploader pasta={null} />
        <p className="text-xs text-muted-foreground">Os arquivos enviados aparecem na biblioteca abaixo assim que ficam prontos.</p>
      </Section>

      <Section title={`Biblioteca (${sel.length} selecionado${sel.length === 1 ? "" : "s"})`}>
        {lk.media.length === 0 && <p className="text-sm text-muted-foreground">Nenhum arquivo pronto na biblioteca ainda.</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {lk.media.map((m) => {
            const on = sel.includes(m.id);
            return (
              <li key={m.id}>
                <button type="button" onClick={() => toggle(m.id)} aria-pressed={on} className={`w-full overflow-hidden rounded-lg border text-left ${on ? "ring-2 ring-primary" : ""}`}>
                  <div className="flex aspect-square items-center justify-center bg-muted text-xs text-muted-foreground">
                    {m.thumb ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.thumb} alt={m.name} loading="lazy" className="size-full object-cover" /> : m.kind === "video" ? "Vídeo" : "Imagem"}
                  </div>
                  <div className="truncate px-2 py-1 text-xs">{on ? `${sel.indexOf(m.id) + 1}. ` : ""}{m.name}</div>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>

      {sel.length > 0 && (
        <Section title="Ordem e grupos">
          <p className="text-xs text-muted-foreground">A ordem define a ordem dos anúncios. Os grupos só valem quando o nível do criativo for “Grupos” (passo Campanha): criativos do mesmo grupo vão juntos no mesmo conjunto.</p>
          <ol className="space-y-1">
            {sel.map((id, i) => (
              <li key={id} className="flex items-center gap-2 text-sm">
                <span className="w-6 text-right text-muted-foreground">{i + 1}.</span>
                <span className="min-w-0 flex-1 truncate">{byId.get(id)?.name ?? id}</span>
                <label className="flex items-center gap-1 text-xs">Grupo
                  <input type="number" min={1} max={50} value={ui.groupOf[id] ?? 1} onChange={(e) => setGroup(id, Math.max(1, Math.round(Number(e.target.value) || 1)))} className={`${field} w-16`} />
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
