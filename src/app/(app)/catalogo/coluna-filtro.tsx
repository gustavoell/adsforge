"use client";
import { Popover } from "@base-ui/react/popover";
import { useMemo, useState } from "react";
import { IconCheck, IconFilter } from "@/components/icons/tabler";
import { IconSortAscendingLetters, IconSortDescendingLetters } from "@/components/icons/tabler-catalogo";
import type { Catalogo } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import { OPS_NUM, OPS_TEXTO, pedeValor, valorColuna, type Coluna, type Cond, type FiltroColuna } from "./logica";

// fundo do popover da referência: sombra md, entra e sai com fade + zoom em 150 ms
export const caixa = "origin-[var(--transform-origin)] border border-border bg-popover text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0";
const nenhuma: Cond = { op: "Nenhuma", v: "", v2: "" };
const campo = "w-full rounded-lg border border-input bg-muted/40 px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none";
const ordenarBtn = "flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
const limparBtn = "flex-1 cursor-pointer rounded-lg bg-muted px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent";
const aplicarBtn = "flex-1 cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground transition-colors hover:opacity-90";
const linkBtn = "cursor-pointer text-[10px] text-primary hover:opacity-80";

// título da coluna que abre o popover de ordenar e filtrar (por valor ou por condição), como na referência
export function ColunaFiltro({ titulo, col, rows, filtro, onFiltro, onOrdem }: {
  titulo: string; col: Coluna; rows: Catalogo[]; filtro?: FiltroColuna; onFiltro: (f?: FiltroColuna) => void; onOrdem: (dir: "asc" | "desc") => void;
}) {
  const numerica = col === "produtos";
  const [open, setOpen] = useState(false);
  const [aba, setAba] = useState<"valor" | "cond">("valor");
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [cond, setCond] = useState<Cond>(nenhuma);
  // valores distintos da coluna com quantas linhas têm cada um
  const valores = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) { const v = valorColuna(r, col); m.set(v, (m.get(v) ?? 0) + 1); }
    return [...m].sort((a, b) => (numerica ? Number(a[0]) - Number(b[0]) : a[0].localeCompare(b[0], "pt-BR")));
  }, [rows, col, numerica]);
  const t = busca.trim().toLowerCase();
  const visiveis = valores.filter(([v]) => !t || v.toLowerCase().includes(t));

  const abrir = (o: boolean) => {
    setOpen(o);
    if (!o) return;
    setBusca("");
    setMarcados(filtro?.valores ?? valores.map(([v]) => v));
    setCond(filtro?.cond ?? nenhuma);
    setAba(filtro?.cond ? "cond" : "valor");
  };
  const fechar = (f?: FiltroColuna) => { onFiltro(f); setOpen(false); };
  const aplicar = () => {
    if (aba === "cond") return fechar(cond.op === "Nenhuma" ? undefined : { cond });
    fechar(valores.every(([v]) => marcados.includes(v)) ? undefined : { valores: marcados });
  };
  const ordenar = (dir: "asc" | "desc") => { onOrdem(dir); setOpen(false); };
  const marcar = (v: string) => setMarcados((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]));
  const rodape = <><button type="button" onClick={() => fechar(undefined)} className={limparBtn}>Limpar filtro</button><button type="button" onClick={aplicar} className={aplicarBtn}>Aplicar</button></>;

  return (
    <Popover.Root open={open} onOpenChange={abrir}>
      <Popover.Trigger className="relative inline-flex cursor-pointer items-center gap-1 font-semibold whitespace-nowrap text-foreground outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50">
        <span>{titulo}</span><IconFilter className="size-3 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} collisionPadding={8} className="z-50">
          <Popover.Popup aria-label={`Filtrar ${titulo}`} className={cn(caixa, "w-auto max-w-[min(92vw,640px)] min-w-[270px] overflow-hidden rounded-xl p-0")}>
            <div className="grid grid-cols-2 gap-1 border-b p-2">
              <button type="button" onClick={() => ordenar("asc")} className={ordenarBtn}><IconSortAscendingLetters className="size-3.5" />Ordenar A → Z</button>
              <button type="button" onClick={() => ordenar("desc")} className={ordenarBtn}><IconSortDescendingLetters className="size-3.5" />Ordenar Z → A</button>
            </div>
            <div className="flex border-b">
              {([["valor", "Filtrar por valor"], ["cond", "Filtrar por condição"]] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={aba === k} onClick={() => setAba(k)} className={cn("flex-1 cursor-pointer px-3 py-2 text-xs font-medium transition-colors", aba === k ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground")}>{l}</button>
              ))}
            </div>
            {aba === "valor" ? (
              <div>
                <div className="border-b p-2">
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar..." aria-label={`Pesquisar valores de ${titulo}`} className={cn(campo, "py-1.5")} />
                </div>
                <div className="flex gap-2 border-b px-2 py-1.5">
                  <button type="button" className={linkBtn} onClick={() => setMarcados(valores.map(([v]) => v))}>Selecionar tudo</button>
                  <span className="text-muted-foreground opacity-40">|</span>
                  <button type="button" className={linkBtn} onClick={() => setMarcados([])}>Limpar</button>
                </div>
                <div className="max-h-[200px] overflow-y-auto p-1">
                  {visiveis.map(([v, n]) => {
                    const on = marcados.includes(v);
                    return (
                      <label key={v} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted">
                        <input type="checkbox" checked={on} onChange={() => marcar(v)} className="peer sr-only" />
                        <span className={cn("flex size-3.5 items-center justify-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring/50", on ? "border-primary bg-primary" : "border-input")}>{on && <IconCheck className="size-2.5 text-primary-foreground" />}</span>
                        <span className="flex-auto break-words pr-2">{v || "—"}</span>
                        <span className="shrink-0 opacity-60">( {n} )</span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex gap-2 border-t p-2">{rodape}</div>
              </div>
            ) : (
              <div className="space-y-3 p-3">
                <select aria-label="Condição" value={cond.op} onChange={(e) => setCond({ ...cond, op: e.target.value })} className={cn(campo, "cursor-pointer appearance-none")}>
                  {(numerica ? OPS_NUM : OPS_TEXTO).map((o) => <option key={o} value={o} className="bg-popover">{o}</option>)}
                </select>
                {pedeValor(cond.op) && <input type={numerica ? "number" : "text"} value={cond.v} onChange={(e) => setCond({ ...cond, v: e.target.value })} placeholder="Valor..." aria-label="Valor" className={campo} />}
                {cond.op === "Entre" && <input type="number" value={cond.v2} onChange={(e) => setCond({ ...cond, v2: e.target.value })} placeholder="Até..." aria-label="Até" className={campo} />}
                <div className="flex gap-2">{rodape}</div>
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
