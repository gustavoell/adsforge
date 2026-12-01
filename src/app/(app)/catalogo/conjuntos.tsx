"use client";
import { useEffect, useRef, useState } from "react";
import { Dica } from "@/components/dica";
import { IconPlus, IconSearch, IconTrash } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { lerConjuntos, type Conjunto, type Leitura } from "./actions";
import { CopiarId } from "./catalogo-view";
import { plural, vazioDe } from "./detalhe-logica";
import { ExcluirConjunto, type Ctx } from "./dialogos";
import { busca, caixaVazia, Erro, Esqueleto } from "./produtos";

// leitura da aba ao abrir e a cada Atualizar; conta o resultado ao pai (contador da aba e "Atualizado há")
export function useLeitura<T>(ler: () => Promise<Leitura<{ items: T[] }>>, recarga: number, onFim: (erro?: string, n?: number) => void, padrao: string) {
  const [st, setSt] = useState<{ items: T[] | null; erro: string | null; lendo: boolean }>({ items: null, erro: null, lendo: true });
  const [versao, setVersao] = useState(0);
  const vez = useRef(0);
  useEffect(() => {
    const minha = ++vez.current;
    void ler().then(
      (r) => {
        if (minha !== vez.current) return;
        if (r.ok) { setSt({ items: r.items, erro: null, lendo: false }); onFim(undefined, r.items.length); } else { setSt({ items: null, erro: r.error, lendo: false }); onFim(r.error); }
      },
      () => { if (minha === vez.current) { setSt({ items: null, erro: padrao, lendo: false }); onFim(padrao); } },
    );
    // ler/onFim mudam a cada render do pai: a leitura só depende de Atualizar e de Tentar de novo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recarga, versao]);
  return { ...st, tentar: () => { setSt((s) => ({ ...s, lendo: true })); setVersao((v) => v + 1); } };
}

export function AbaConjuntos({ ctx, dono, recarga, onFim }: { ctx: Ctx; dono: boolean; recarga: number; onFim: (erro?: string, n?: number) => void }) {
  const padrao = "Não deu para ler os conjuntos deste catálogo agora.";
  const l = useLeitura(() => lerConjuntos(ctx), recarga, onFim, padrao);
  const [q, setQ] = useState("");
  const [excluir, setExcluir] = useState<Conjunto | null>(null);
  const t = q.trim().toLowerCase();
  const todos = l.items ?? [];
  const lista = todos.filter((c) => !t || c.name.toLowerCase().includes(t) || c.id.includes(t));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-auto sm:max-w-88 sm:flex-[1_1_14rem]">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} placeholder="Conjunto ou ID" aria-label="Buscar conjunto pelo nome ou ID" className={busca} />
        </label>
        {l.items && <span className="text-xs text-muted-foreground tabular-nums">{t ? `${lista.length} de ${plural(todos.length, "conjunto", "conjuntos")}` : plural(todos.length, "conjunto", "conjuntos")}</span>}
        {dono && (
          <div className="sm:ml-auto">
            {/* desligado como na própria referência: conjunto nasce dos produtos marcados */}
            <Dica text="Marque os produtos na aba Produtos e use Criar conjunto.">
              <span tabIndex={0} className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-md border px-3 text-sm font-medium opacity-50" aria-disabled="true">
                <IconPlus className="size-4" />Novo conjunto<span className="sr-only">. Marque os produtos na aba Produtos e use Criar conjunto.</span>
              </span>
            </Dica>
          </div>
        )}
      </div>
      {l.lendo && !l.items ? <Esqueleto />
        : l.erro ? <Erro texto={l.erro} onTentar={l.tentar} tentando={l.lendo} />
        : !todos.length ? <div className={caixaVazia}>{vazioDe(0, "conjunto", "conjuntos")}</div>
        : !lista.length ? <div className={caixaVazia}><span>Nenhum conjunto com esse nome ou ID.</span><Button variant="outline" className="h-8 px-3" onClick={() => setQ("")}>Limpar busca</Button></div>
        : (
          <ul aria-label="Conjuntos do catálogo" className="@container divide-y rounded-lg border">
            {lista.map((c) => (
              <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-3 @2xl:min-h-14 @2xl:grid-cols-[minmax(0,1fr)_9rem_auto]">
                <div className="flex min-w-0 flex-col items-start gap-1"><span className="text-sm font-medium break-words">{c.name}</span><CopiarId id={c.id} /></div>
                <span className="col-start-1 text-sm text-muted-foreground tabular-nums @2xl:col-start-2 @2xl:row-start-1">{c.products === null ? "-" : plural(c.products, "produto", "produtos")}</span>
                {dono && <Button variant="outline" size="icon" className="col-start-2 row-start-1 size-8 @2xl:col-start-3" aria-label={`Excluir conjunto ${c.name}`} onClick={() => setExcluir(c)}><IconTrash /></Button>}
              </li>
            ))}
          </ul>
        )}
      {excluir && <ExcluirConjunto ctx={ctx} conjunto={excluir} onClose={() => setExcluir(null)} onFeito={l.tentar} />}
    </div>
  );
}
