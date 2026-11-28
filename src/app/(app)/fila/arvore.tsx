"use client";
import { AppWindow, ChevronDown, Folder, LayoutGrid, Maximize2, Store } from "lucide-react";
import { useState } from "react";

// "Detalhes do processamento" do lote aberto, como na referência: conta > campanha > conjunto > anúncio
export type ItemArvore = { id: string; level: string; name: string; status: string; error: string | null; parentId: string | null; accountId: string; account: string };
type No = { id: string; nome: string; nivel: string; status: string; erro: string | null; filhos: No[] };

const ICONE: Record<string, [typeof Store, string]> = {
  conta: [Store, "text-[#4ade80]"], campaign: [Folder, "text-primary"], adset: [LayoutGrid, "text-orange-400"], ad: [AppWindow, "text-purple-400"],
};
const NIVEL: Record<string, string> = { conta: "Conta de anúncio", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };
const STATUS: Record<string, string> = { done: "Concluído", failed: "Falhou", running: "Processando", pending: "Pendente", canceled: "Cancelado" };
const tom = (s: string) => (s === "done" ? "border-[#4ade80]/25 bg-[#4ade80]/5" : s === "failed" ? "border-red-500/25 bg-red-500/5" : "border-border/60 bg-muted/20");

// a conta fica verde quando tudo dela terminou, vermelha se algo falhou
const statusConta = (itens: ItemArvore[]) => (itens.some((i) => i.status === "failed") ? "failed" : itens.every((i) => i.status === "done") ? "done" : "pending");

export function montarArvore(items: ItemArvore[]): No[] {
  const filhos = new Map<string | null, ItemArvore[]>();
  for (const i of items) filhos.set(i.parentId, [...(filhos.get(i.parentId) ?? []), i]);
  const no = (i: ItemArvore): No => ({ id: i.id, nome: i.name, nivel: i.level, status: i.status, erro: i.error, filhos: (filhos.get(i.id) ?? []).map(no) });
  const contas = new Map<string, ItemArvore[]>();
  for (const i of items) contas.set(i.accountId, [...(contas.get(i.accountId) ?? []), i]);
  return [...contas].map(([id, its]) => ({
    id: `conta-${id}`, nome: its[0].account, nivel: "conta", status: statusConta(its), erro: null,
    filhos: its.filter((i) => !i.parentId || !items.some((p) => p.id === i.parentId)).map(no),
  }));
}

export function Arvore({ items }: { items: ItemArvore[] }) {
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const alternar = (id: string) => setFechados((f) => { const n = new Set(f); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const raiz = montarArvore(items);

  const linha = (n: No, prof: number): React.ReactNode => {
    const [Icone, cor] = ICONE[n.nivel] ?? ICONE.ad;
    const aberto = !fechados.has(n.id);
    return (
      <div key={n.id} className="overflow-hidden">
        {/* recuo de 12px por nível; a seta não ocupa espaço (-m-2), a folha reserva 16px, como na referência */}
        <div aria-label={`${NIVEL[n.nivel] ?? n.nivel} ${n.nome}, status: ${STATUS[n.status] ?? n.status}`} className={`flex min-w-0 items-center gap-2.5 rounded-md border py-2 pr-3 text-xs ${tom(n.status)}`} style={{ paddingLeft: prof * 12 }}>
          {prof > 0 && <span aria-hidden className="h-px w-3 shrink-0 bg-muted-foreground/40" />}
          {n.filhos.length > 0
            ? <button type="button" aria-label={aberto ? "Colapsar" : "Expandir"} onClick={() => alternar(n.id)} className="-m-2 flex size-4 shrink-0 cursor-pointer items-center justify-center rounded p-2 text-muted-foreground hover:bg-muted/40"><ChevronDown className={`size-3 shrink-0 transition-transform ${aberto ? "" : "-rotate-90"}`} /></button>
            : <span aria-hidden className="size-4 shrink-0" />}
          <span className={`flex min-w-0 items-center gap-1.5 ${prof > 0 ? "-mx-1 -my-0.5 rounded border border-transparent px-1 py-0.5" : ""}`}>
            <Icone className={`size-4 shrink-0 ${cor}`} />
            <span className="truncate text-[13px] font-medium text-foreground/80">{n.nome}</span>
          </span>
          {n.erro && <span className="min-w-0 truncate text-[11px] text-red-400" title={n.erro}>{n.erro}</span>}
        </div>
        {aberto && n.filhos.length > 0 && (
          <div className="relative">
            <div aria-hidden className="absolute bottom-2 top-0 w-px bg-muted-foreground/20" style={{ left: 25 + prof * 12 }} />
            {n.filhos.map((f) => linha(f, prof + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mt-4 border-t border-dashed border-border pt-4">
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-muted-foreground">Detalhes do processamento</span>
          <button type="button" aria-label="Expandir todos os itens" onClick={() => setFechados(new Set())} className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[10px] font-medium hover:bg-accent hover:text-accent-foreground">
            <Maximize2 className="size-3" />Expandir
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1 border-b border-border pb-1 text-center text-[10px] font-medium text-muted-foreground">
          {([["conta", Store, "text-[#4ade80]"], ["campanhas", Folder, "text-primary"], ["conjuntos", LayoutGrid, "text-orange-500"], ["anúncios", AppWindow, "text-purple-500"]] as const).map(([l, I, c]) => (
            <div key={l} className="flex items-center justify-center gap-1"><I className={`size-3 ${c}`} /><span>{l}</span></div>
          ))}
        </div>
        {raiz.length
          ? <div className="max-h-[500px] space-y-0.5 overflow-y-auto overflow-x-hidden">{raiz.map((n) => linha(n, 0))}</div>
          : <p className="py-2 text-xs text-muted-foreground">Este lote não tem itens.</p>}
      </div>
    </div>
  );
}
