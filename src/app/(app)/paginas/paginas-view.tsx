"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { ArrowDown, ArrowUp, Check, Loader2, Pencil, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type ReactElement, type ReactNode } from "react";
import { toast } from "sonner";
import { sincronizarTodas } from "@/app/(app)/contas/actions";
import { Facebook } from "@/components/app/facebook-icon";
import { Select } from "@/components/app/select";
import { Dica } from "@/components/dica";
import {
  IconBan, IconCircleCheck, IconCopy, IconExternalLink, IconEye, IconFilter, IconInfoCircle,
  IconRefresh, IconSearch, IconStack2, IconTrash,
} from "@/components/icons/tabler";
import { SeloIndisponivel } from "@/components/indisponivel";
import { IconBrandPagekit, IconCloudDownload, IconHelpCircle, IconShieldLock } from "./icones";
import { Button } from "@/components/ui/button";
import type { PagePoolWithItems } from "@/lib/paginas-pools";
import { cn } from "@/lib/utils";
import {
  alterarBlacklistPaginas, apagarPaginas, atualizarPoolPaginas, criarPoolPaginas, excluirPoolPaginas, paginasAptas, sincronizarSlots,
} from "./actions";
import { casaApta, casaStatus, COLUNAS_PADRAO, COLUNAS_PAGINAS, ordemSlots, STATUS_OPCOES, type ColunaPaginaId, type Slots } from "./logica";
import { Tabela, type Coluna } from "./tabela";

export type PaginaRow = {
  id: string; fbId: string; name: string; picture: string | null; canAdvertise: boolean; ig: string | null; category: string | null;
  connectionId: string; connection: string; access: "BM" | "Perfil";
  blacklisted: boolean; blacklistedAt: string | null;
  slots: Slots | null;
};

const selo = "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium";
// dica de duas linhas da referência: título 12/500 e explicação 12/400 logo abaixo
const dica2 = (titulo: string, texto: string) => <><p className="font-medium">{titulo}</p><p className="mt-1 opacity-70">{texto}</p></>;
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function SelectBtn({ label, w, icon, value, onChange, children }: { label: string; w: string; icon: ReactNode; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className={`relative ${w}`}>
      <span className="pointer-events-none absolute left-3 top-1/2 z-[1] -translate-y-1/2 text-muted-foreground">{icon}</span>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-[8px] border border-input bg-input/30 pl-9 pr-3 text-[14px] outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">{children}</Select>
    </label>
  );
}

// ícone da linha (Facebook / olho) que abre, em cima, "Abrir em nova aba" e "Copiar URL" do link
function LinkPop({ url, label, children }: { url: string; label: string; children: ReactElement }) {
  const item = "size-8 p-0";
  return (
    <Popover.Root>
      <Popover.Trigger render={<Button variant="ghost" aria-label={label} className="size-8 p-0 data-[popup-open]:bg-accent/50" />}>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" sideOffset={4} className="z-50">
          <Popover.Popup className="flex w-auto origin-[var(--transform-origin)] gap-0.5 rounded-[8px] border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <Dica delay={200} text="Abrir em nova aba">
              <Button variant="ghost" aria-label="Abrir em nova aba" className={item} onClick={() => window.open(url, "_blank", "noopener,noreferrer")}><IconExternalLink className="size-4" /></Button>
            </Dica>
            <Dica delay={200} text="Copiar URL">
              <Button
                variant="ghost" aria-label="Copiar URL" className={item}
                onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("URL copiada!"), () => toast.error("Não foi possível copiar a URL"))}
              ><IconCopy className="size-4" /></Button>
            </Dica>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// confirmação no padrão AlertDialog da referência (o mesmo da Fila)
function Confirmar({ open, onOpenChange, titulo, texto, sim, perigo, onSim }: { open: boolean; onOpenChange: (o: boolean) => void; titulo: string; texto: ReactNode; sim: string; perigo?: boolean; onSim: () => void }) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[10px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
          <div className="flex flex-col gap-2 text-center sm:text-left">
            <AlertDialog.Title className="text-lg font-semibold">{titulo}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">{texto}</AlertDialog.Description>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Close render={<Button variant="outline" />}>Cancelar</AlertDialog.Close>
            <AlertDialog.Close render={<Button className={cn(perigo && "bg-destructive text-white hover:bg-destructive")} />} onClick={onSim}>{sim}</AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function PoolModal({
  open,
  onOpenChange,
  pool,
  rows,
  perfis,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  pool: PagePoolWithItems | null;
  rows: PaginaRow[];
  perfis: { id: string; name: string }[];
  onSaved: () => void;
}) {
  const [name, setName] = useState(pool?.name ?? "");
  const [description, setDescription] = useState(pool?.description ?? "");
  // mantém apenas páginas não blacklisted no estado de envio; blacklisted antigas são listadas à parte
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    (pool?.items ?? []).filter((it) => !it.blacklisted).map((it) => it.pageId),
  );
  const [busca, setBusca] = useState("");
  const [origem, setOrigem] = useState("");
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const elegiveis = useMemo(() => rows.filter((r) => !r.blacklisted), [rows]);
  const blacklistedCount = rows.length - elegiveis.length;
  const legacyBlacklisted = useMemo(
    () => (pool?.items ?? []).filter((it) => it.blacklisted),
    [pool],
  );

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return elegiveis.filter(
      (r) => (!origem || r.connectionId === origem) && (!q || `${r.name} ${r.fbId}`.toLowerCase().includes(q)),
    );
  }, [elegiveis, origem, busca]);

  const toggle = (id: string) => {
    setSelectedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const mover = (idx: number, delta: -1 | 1) => {
    setSelectedIds((cur) => {
      const next = [...cur];
      const alvo = idx + delta;
      if (alvo < 0 || alvo >= next.length) return cur;
      [next[idx], next[alvo]] = [next[alvo], next[idx]];
      return next;
    });
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErro(null);
    const payload = { name, description, pageIds: selectedIds };
    const res = pool ? await atualizarPoolPaginas(pool.id, payload) : await criarPoolPaginas(payload);
    setSaving(false);
    if (!res.ok) {
      setErro(res.error);
      return;
    }
    toast.success(pool ? "Pool atualizado!" : "Pool criado!");
    onOpenChange(false);
    onSaved();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[min(720px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[14px] border border-border bg-background shadow-lg outline-none">
          <div className="flex items-start justify-between border-b border-border px-6 py-4">
            <div>
              <Dialog.Title className="text-lg font-semibold">
                {pool ? "Editar Pool de Páginas" : "Novo Pool de Páginas"}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-muted-foreground">
                Organize páginas ativas para distribuição determinística em rodízio na criação em massa.
              </Dialog.Description>
            </div>
            <Dialog.Close aria-label="Fechar" disabled={saving} className="rounded-xs opacity-70 hover:opacity-100">
              <X className="size-4" />
            </Dialog.Close>
          </div>

          <form onSubmit={salvar} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="block text-xs font-medium">Nome do pool *</span>
                  <input
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Pool Oferta Principal"
                    className="h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="block text-xs font-medium">Descrição (opcional)</span>
                  <input
                    maxLength={400}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Observação operacional sobre este grupo"
                    className="h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </label>
              </div>

              {legacyBlacklisted.length > 0 && (
                <div className="rounded-[8px] border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                  {legacyBlacklisted.length} {legacyBlacklisted.length === 1 ? "página deste pool foi movida para a Blacklist" : "páginas deste pool foram movidas para a Blacklist"} ({legacyBlacklisted.map((i) => i.name).join(", ")}) e será removida do pool ao salvar.
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex flex-col rounded-[10px] border border-border bg-muted/20 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Páginas disponíveis ({elegiveis.length})</span>
                    {blacklistedCount > 0 && (
                      <span className="text-[11px] text-muted-foreground">{blacklistedCount} na blacklist ocultas</span>
                    )}
                  </div>
                  <div className="mb-2 flex gap-2">
                    <div className="relative flex-1">
                      <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                        placeholder="Buscar página..."
                        aria-label="Buscar página para o pool"
                        className="h-8 w-full rounded-[8px] border border-input bg-background pl-8 pr-2.5 text-xs outline-none focus-visible:border-ring"
                      />
                    </div>
                    <Select
                      aria-label="Filtrar origem no pool"
                      value={origem}
                      onChange={(e) => setOrigem(e.target.value)}
                      className="h-8 w-[130px] rounded-[8px] border border-input bg-background px-2 text-xs outline-none"
                    >
                      <option value="">Todas origens</option>
                      {perfis.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </div>
                  <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
                    {filtradas.map((r) => {
                      const on = selectedIds.includes(r.id);
                      return (
                        <li key={r.id}>
                          <button
                            type="button"
                            onClick={() => toggle(r.id)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-[8px] border px-2.5 py-1.5 text-left text-xs transition-colors",
                              on ? "border-primary/40 bg-primary/10" : "border-transparent hover:bg-accent/50",
                            )}
                          >
                            <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] border", on ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                              {on && <Check className="size-3" strokeWidth={3} />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{r.name}</span>
                              <span className="block truncate text-[10px] text-muted-foreground">
                                {r.connection} · {r.fbId}{!r.canAdvertise ? " · Sem permissão" : ""}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {!filtradas.length && (
                      <li className="py-6 text-center text-xs text-muted-foreground">Nenhuma página elegível encontrada.</li>
                    )}
                  </ul>
                </div>

                <div className="flex flex-col rounded-[10px] border border-border bg-muted/20 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Ordem no rodízio ({selectedIds.length})</span>
                    {selectedIds.length > 0 && (
                      <button type="button" onClick={() => setSelectedIds([])} className="text-[11px] text-muted-foreground hover:text-foreground">
                        Limpar
                      </button>
                    )}
                  </div>
                  <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
                    {selectedIds.map((id, idx) => {
                      const r = byId.get(id);
                      if (!r) return null;
                      return (
                        <li key={id} className="flex items-center gap-2 rounded-[8px] border border-border bg-background px-2.5 py-1.5 text-xs">
                          <span className="w-5 shrink-0 text-center font-mono text-[11px] text-muted-foreground">#{idx + 1}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{r.name}</span>
                            <span className="block truncate text-[10px] text-muted-foreground">{r.connection}</span>
                          </span>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <Button type="button" variant="ghost" size="icon" aria-label={`Subir ${r.name}`} disabled={idx === 0} onClick={() => mover(idx, -1)} className="size-6">
                              <ArrowUp className="size-3" />
                            </Button>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Descer ${r.name}`} disabled={idx === selectedIds.length - 1} onClick={() => mover(idx, 1)} className="size-6">
                              <ArrowDown className="size-3" />
                            </Button>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${r.name} do pool`} onClick={() => toggle(id)} className="size-6 text-destructive hover:text-destructive">
                              <X className="size-3" />
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                    {!selectedIds.length && (
                      <li className="py-10 text-center text-xs text-muted-foreground">
                        Selecione páginas à esquerda para compor este pool.
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              {erro && <p role="alert" className="text-xs text-destructive">{erro}</p>}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4">
              <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
                {pool ? "Salvar alterações" : "Criar Pool"}
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function PaginasView({
  rows,
  perfis,
  contas,
  pools,
  dono,
  canWrite,
}: {
  rows: PaginaRow[];
  perfis: { id: string; name: string }[];
  contas: { id: string; name: string }[];
  pools: PagePoolWithItems[];
  dono: boolean;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [aba, setAba] = useState<"paginas" | "pools">("paginas");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [origem, setOrigem] = useState("");
  // "Aptas na conta": ids do Facebook das páginas que a conta escolhida pode usar (lidos da Meta, guardados por conta nesta tela)
  const [conta, setConta] = useState("");
  const [aptas, setAptas] = useState<Set<string> | null>(null);
  const cacheAptas = useRef(new Map<string, Set<string>>());
  const contaAlvo = useRef("");
  const [lendoAptas, startAptas] = useTransition();
  const [sel, setSel] = useState<string[]>([]);
  const [conf, setConf] = useState<"" | "buscar" | "apagar">("");
  const [syncing, start] = useTransition();
  const [syncingSlots, startSlots] = useTransition();
  const [apagando, startApagar] = useTransition();
  const [atualizandoBlacklist, startBlacklist] = useTransition();

  // estado da aba Pools de Páginas
  const [buscaPool, setBuscaPool] = useState("");
  const [poolModal, setPoolModal] = useState<{ open: boolean; pool: PagePoolWithItems | null; key: number }>({ open: false, pool: null, key: 0 });
  const [poolExcluir, setPoolExcluir] = useState<PagePoolWithItems | null>(null);
  const [excluindoPool, startExcluirPool] = useTransition();

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) =>
      (!t || `${r.name} ${r.fbId}`.toLowerCase().includes(t)) &&
      casaStatus(status, r.canAdvertise, r.blacklisted) &&
      (!origem || r.connectionId === origem) &&
      casaApta(aptas, r.fbId));
  }, [rows, q, status, origem, aptas]);

  const poolsFiltrados = useMemo(() => {
    const t = buscaPool.trim().toLowerCase();
    if (!t) return pools;
    return pools.filter(
      (p) =>
        p.name.toLowerCase().includes(t) ||
        (p.description ?? "").toLowerCase().includes(t) ||
        p.items.some((it) => it.name.toLowerCase().includes(t) || it.fbPageId.includes(t)),
    );
  }, [pools, buscaPool]);

  const escolherConta = (id: string) => {
    setConta(id);
    contaAlvo.current = id;
    const c = id ? cacheAptas.current.get(id) : null;
    if (!id || c) return setAptas(c ?? null);
    // enquanto lê, a lista e o contador ficam como estavam; resposta de uma conta já trocada é ignorada
    startAptas(async () => {
      const r = await paginasAptas(id);
      if (contaAlvo.current !== id) return;
      if (r.ok) { const s = new Set(r.ids); cacheAptas.current.set(id, s); setAptas(s); }
      else { toast.error(r.error); setConta(""); contaAlvo.current = ""; setAptas(null); }
    });
  };
  // "deste perfil": o escolhido em Origem; sem escolha, todos os perfis com páginas
  const alvoApagar = origem ? [origem] : [...new Set(rows.map((r) => r.connectionId))];
  const nApagar = rows.filter((r) => alvoApagar.includes(r.connectionId)).length;
  const nBlacklist = rows.filter((r) => r.blacklisted).length;

  const buscar = () => start(async () => {
    const id = toast.loading("Importando páginas...");
    const r = await sincronizarTodas();
    if (r.ok) toast.success(r.msg, { id, duration: 5000 });
    else toast.error(r.error, { id, duration: 10000 });
    router.refresh();
  });
  const sincronizar = () => startSlots(async () => {
    const id = toast.loading("Lendo os slots das páginas na Meta...");
    const r = await sincronizarSlots();
    const msg = r.ok ? `${r.paginas} ${r.paginas === 1 ? "página atualizada" : "páginas atualizadas"}` : "";
    if (!r.ok) toast.error(r.error, { id, duration: 10000 });
    else if (r.avisos.length) toast.warning(msg, { id, duration: 10000, description: r.avisos.slice(0, 3).join(" · ") + (r.avisos.length > 3 ? ` · e mais ${r.avisos.length - 3}` : "") });
    else toast.success(msg, { id });
    router.refresh();
  });
  const apagar = () => startApagar(async () => {
    const id = toast.loading("Removendo páginas...");
    const r = await apagarPaginas(alvoApagar);
    if (r.ok) { toast.success(`${r.apagadas} páginas removidas`, { id }); setSel([]); }
    else toast.error(r.error, { id });
    router.refresh();
  });
  const atualizarBlacklist = (ids: string[], blacklisted: boolean) => startBlacklist(async () => {
    const id = toast.loading(blacklisted ? "Movendo para blacklist..." : "Removendo da blacklist...");
    const r = await alterarBlacklistPaginas(ids, blacklisted);
    if (r.ok) {
      toast.success(
        blacklisted
          ? `${r.updated} ${r.updated === 1 ? "página adicionada" : "páginas adicionadas"} à blacklist`
          : `${r.updated} ${r.updated === 1 ? "página removida" : "páginas removidas"} da blacklist`,
        { id },
      );
      if (ids.length > 1) setSel([]);
      router.refresh();
    } else {
      toast.error(r.error, { id });
    }
  });
  const confirmarExcluirPool = () => {
    if (!poolExcluir) return;
    const alvo = poolExcluir;
    startExcluirPool(async () => {
      const id = toast.loading("Excluindo pool...");
      const r = await excluirPoolPaginas(alvo.id);
      if (r.ok) {
        toast.success(`Pool "${alvo.name}" excluído`, { id });
        setPoolExcluir(null);
        router.refresh();
      } else {
        toast.error(r.error, { id });
      }
    });
  };

  const fbUrl = (r: PaginaRow) => `https://facebook.com/${r.fbId}`;
  const definicoes: Record<ColunaPaginaId, Omit<Coluna<PaginaRow>, "id" | "defaultVisible">> = {
    pagina: {
      header: "Página", sortValue: (r) => r.name, size: 320, min: 200, max: 450,
      cell: (r) => (
        <div className={cn("flex max-w-[320px] items-center gap-3", r.blacklisted && "opacity-75")}>
          {r.picture
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={r.picture} alt="" loading="lazy" className="size-8 shrink-0 rounded-full object-cover" />
            : <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary">{r.name.slice(0, 1).toUpperCase()}</span>}
          <div className="min-w-0">
            <div className="truncate text-sm font-medium" title={r.name}>{r.name}</div>
            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">ID: {r.fbId}</div>
          </div>
        </div>
      ),
    },
    slots: {
      header: "Slots Disponíveis", sortValue: (r) => ordemSlots(r.slots), size: 170, min: 140, max: 220,
      extra: (
        <Dica className="max-w-[280px] text-center" text={dica2("Limite de anúncios por página", "Anúncios ativos ou em análise que a Meta permite por página. No limite, anúncios novos não publicam.")}>
          <span aria-label="Sobre os slots" tabIndex={0} className="inline-flex cursor-help text-muted-foreground"><IconInfoCircle className="size-3.5" /></span>
        </Dica>
      ),
      cell: (r) => {
        const s = r.slots;
        if (!s) return <span className="text-xs text-muted-foreground">Não sincronizado</span>;
        const pct = s.limite === null ? 0 : s.limite === 0 ? 100 : Math.min(100, (s.usados / s.limite) * 100);
        return (
          <Dica delay={300} text={`${s.usados} em uso${s.limite === null ? ", sem limite informado pela Meta" : ` de ${s.limite}`} · lido em ${quando(s.sincronizadoEm)}`}>
            <div className="min-w-[120px] cursor-help">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium tabular-nums">{s.livres ?? "—"}</span>
                <span className="text-muted-foreground tabular-nums">/ {s.limite ?? "—"}</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", pct >= 90 ? "bg-destructive" : pct >= 70 ? "bg-warning" : "bg-success")} style={{ width: `${pct}%` }} />
              </div>
            </div>
          </Dica>
        );
      },
    },
    status: {
      header: "Status", sortValue: (r) => (r.blacklisted ? 0 : r.canAdvertise ? 2 : 1), size: 220, min: 120, max: 320,
      cell: (r) => r.blacklisted
        ? (
          <Dica delay={300} className="max-w-[280px] text-center" text={dica2("Página na Blacklist", "Ocultada ao criar campanhas e ignorada automaticamente nos pools.")}>
            <span className={`${selo} cursor-help border-destructive/30 bg-destructive/10 text-destructive`}><IconBan className="size-3" />Blacklist</span>
          </Dica>
        )
        : r.canAdvertise
          ? (
            <Dica delay={300} className="max-w-[280px] text-center" text={dica2("O status desta página nunca foi verificado", "O AdsForge ainda não confirmou a saúde desta página com o Facebook. Isso não impede anunciar com ela.")}>
              <span className={`${selo} cursor-help border-muted-foreground/20 bg-muted/50 text-muted-foreground`}><IconHelpCircle className="size-3" />Não verificado</span>
            </Dica>
          )
          : <span className={`${selo} border-warning/20 bg-warning/10 text-warning`}><IconShieldLock className="size-3" />Sem permissão de anunciante</span>,
    },
    categoria: { header: "Categoria", sortValue: (r) => r.category, size: 150, cell: (r) => <span className="text-sm text-muted-foreground">{r.category ?? "—"}</span> },
    acesso: {
      header: "Tipo de Acesso", sortValue: (r) => r.access, size: 100, min: 80, max: 120,
      cell: (r) => {
        const cor = r.access === "Perfil" ? "border-purple-500/20 bg-purple-500/10 text-purple-500" : "border-blue-500/20 bg-blue-500/10 text-blue-500";
        const s = <span className={`${selo} cursor-help ${cor}`}><span className={`size-1.5 animate-pulse rounded-full ${r.access === "Perfil" ? "bg-purple-500" : "bg-blue-500"}`} />{r.access}</span>;
        // texto da dica do selo BM não foi visto na referência: sem dica
        return r.access === "Perfil" ? <Dica delay={300} className="max-w-[280px] text-center" text={dica2("Acesso via Perfil", "Acesso administrativo direto pelo seu perfil pessoal do Facebook")}>{s}</Dica> : s;
      },
    },
    conexao: {
      header: "Origem / Acesso", menu: "Nome do Perfil", sortValue: (r) => r.connection, size: 200, min: 150, max: 300,
      cell: (r) => (
        <Dica delay={300} text="Perfil do Facebook que tem acesso a esta página">
          <span className="flex cursor-help items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#1877F2]/10"><Facebook className="size-3.5 text-link" /></span>
            <span className="text-sm break-words" title={r.connection}>{r.connection}</span>
          </span>
        </Dica>
      ),
    },
    origem: {
      header: "Origem", size: 120, min: 100, max: 160,
      cell: () => (
        <Dica delay={300} text="Importada via Facebook API (pode ter limitações)">
          <span className={`${selo} cursor-help border-blue-500/20 bg-blue-500/10 text-blue-500`}><IconCloudDownload className="size-3" />API</span>
        </Dica>
      ),
    },
    // opcional da referência ("IG @"), escondida por padrão
    ig: { header: "IG @", sortValue: (r) => r.ig, cell: (r) => <span className="text-sm text-muted-foreground">{r.ig ?? "—"}</span> },
  };
  const colunas: Coluna<PaginaRow>[] = [
    ...COLUNAS_PAGINAS.map((id) => ({ id, ...definicoes[id], ...(!COLUNAS_PADRAO.includes(id) ? { defaultVisible: false } : {}) })),
    {
      id: "acoes", header: "", fixa: true, size: 170,
      cell: (r) => (
        // aparece no hover da linha; fica à vista com foco por teclado ou com o popover aberto
        <div className="flex justify-end gap-1 pr-1 opacity-0 transition-opacity group-hover/linha:opacity-100 focus-within:opacity-100 has-[[data-popup-open]]:opacity-100">
          <LinkPop url={fbUrl(r)} label="Página no Facebook"><Facebook className="size-4 text-link" /></LinkPop>
          <LinkPop url={`https://business.facebook.com/latest/home?asset_id=${r.fbId}`} label="Página no Meta Business Suite"><IconEye className="size-4" /></LinkPop>
          {canWrite && (
            r.blacklisted ? (
              <Dica text="Remover da Blacklist">
                <Button
                  variant="ghost"
                  disabled={atualizandoBlacklist}
                  aria-label="Remover da Blacklist"
                  onClick={() => atualizarBlacklist([r.id], false)}
                  className="size-8 p-0 text-success hover:bg-success/10 hover:text-success"
                >
                  <IconCircleCheck className="size-4" />
                </Button>
              </Dica>
            ) : (
              <Dica text="Adicionar à Blacklist">
                <Button
                  variant="ghost"
                  disabled={atualizandoBlacklist}
                  aria-label="Adicionar à Blacklist"
                  onClick={() => atualizarBlacklist([r.id], true)}
                  className="size-8 p-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <IconBan className="size-4" />
                </Button>
              </Dica>
            )
          )}
        </div>
      ),
    },
  ];

  const escolhidas = rows.filter((r) => sel.includes(r.id));
  const barra = escolhidas.length > 0 && (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-2">
        <span role="status" className="text-xs font-medium text-primary">{escolhidas.length} selecionados</span>
        <Button variant="ghost" className="h-6 border-0 px-2 text-xs hover:bg-primary/20" onClick={() => setSel([])}>Limpar</Button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="outline" className="h-7 border-blue-500/20 bg-blue-500/5 px-2.5 text-xs text-blue-600 hover:bg-blue-500/10 hover:text-blue-600" onClick={() => escolhidas.forEach((r) => window.open(fbUrl(r), "_blank", "noopener,noreferrer"))}>
          <IconExternalLink className="mr-1 size-3" />Abrir no Facebook ({escolhidas.length})
        </Button>
        {canWrite && (
          <>
            <Button
              variant="outline"
              disabled={atualizandoBlacklist}
              onClick={() => atualizarBlacklist(escolhidas.map((r) => r.id), true)}
              className="h-7 border-destructive/20 bg-destructive/5 px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <IconBan className="mr-1 size-3" />Blacklist
            </Button>
            <Button
              variant="outline"
              disabled={atualizandoBlacklist}
              onClick={() => atualizarBlacklist(escolhidas.map((r) => r.id), false)}
              className="h-7 border-success/20 bg-success/5 px-2.5 text-xs text-success hover:bg-success/10 hover:text-success"
            >
              <IconCircleCheck className="mr-1 size-3" />Remover Blacklist
            </Button>
          </>
        )}
      </div>
    </div>
  );

  return (
    // altura da tela: o corpo da tabela rola dentro do cartão com o cabeçalho e os paginadores à vista (radius-2xl do AdsForge é 14, a referência usa 16)
    <section className="flex h-[calc(100svh-112px)] min-h-[480px] flex-col overflow-x-hidden rounded-[16px] border border-border bg-card shadow-sm">
      <h1 className="sr-only">Páginas</h1>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-6 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Seções de páginas" className="inline-flex rounded-[10px] border border-border bg-background/60 p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={aba === "paginas"}
              onClick={() => setAba("paginas")}
              className={cn(
                "flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
                aba === "paginas" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <IconBrandPagekit className="size-3.5" />
              Páginas ({rows.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={aba === "pools"}
              onClick={() => setAba("pools")}
              className={cn(
                "flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
                aba === "pools" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <IconStack2 className="size-3.5" />
              Pools de Páginas ({pools.length})
            </button>
          </div>
          {aba === "paginas" ? (
            <p className="min-w-0 text-xs text-muted-foreground">
              {shown.length} de {rows.length} páginas{nBlacklist > 0 ? ` · ${nBlacklist} na blacklist` : ""}
            </p>
          ) : (
            <p className="min-w-0 text-xs text-muted-foreground">
              {poolsFiltrados.length} de {pools.length} {pools.length === 1 ? "pool" : "pools"}
            </p>
          )}
        </div>

        {aba === "paginas" ? (
          <div className="flex flex-wrap items-center gap-2">
            {dono && (
              <Dica text="Re-importar páginas de todas as contas via API do Facebook">
                <Button variant="outline" className="h-9 gap-2 px-2.5" disabled={syncing} onClick={() => (rows.length ? setConf("buscar") : buscar())}>
                  {syncing ? <Loader2 className="size-4 animate-spin" /> : <IconCloudDownload className="size-4" />}Buscar via API
                </Button>
              </Dica>
            )}
            {dono && (
              <Dica text="Ler na Meta o limite de anúncios de cada página (todas as contas conectadas)">
                <Button variant="outline" className="h-9 gap-2 px-2.5" disabled={syncingSlots} onClick={sincronizar}>
                  {syncingSlots ? <Loader2 className="size-4 animate-spin" /> : <IconRefresh className="size-4" />}Sincronizar Slots
                </Button>
              </Dica>
            )}
            {dono && rows.length > 0 && (
              <Dica text="Remover todas as páginas deste perfil">
                <Button
                  variant="outline" disabled={apagando} onClick={() => setConf("apagar")}
                  className="h-9 gap-2 border-destructive/20 px-2.5 text-destructive hover:bg-destructive/10"
                ><IconTrash className="size-4" />Deletar Todas</Button>
              </Dica>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Button
                className="h-9 gap-1.5 px-3"
                onClick={() => setPoolModal((m) => ({ open: true, pool: null, key: m.key + 1 }))}
              >
                <Plus className="size-4" />
                Novo Pool
              </Button>
            )}
          </div>
        )}
      </div>

      {aba === "paginas" ? (
        <>
          <div className="border-b border-border bg-muted/20 px-6 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SelectBtn label="Status" w="w-[180px]" icon={<IconFilter className="size-4" />} value={status} onChange={setStatus}>
                <option value="">Todos os Status</option>
                {STATUS_OPCOES.map((o) => (
                  <option key={o.value} value={o.value} disabled={o.indisponivel}>
                    <span className="flex items-center gap-2"><span className={`size-2 shrink-0 rounded-full ${o.dot}`} />{o.label}{o.indisponivel && <SeloIndisponivel className="py-0 leading-4" />}</span>
                  </option>
                ))}
              </SelectBtn>
              <SelectBtn label="Origem" w="w-[200px]" icon={<Facebook className="size-4" />} value={origem} onChange={setOrigem}>
                <option value="">Todas as Origens</option>
                {perfis.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </SelectBtn>
              <SelectBtn label="Aptas na conta" w="w-[170px]" icon={lendoAptas ? <Loader2 className="size-3.5 animate-spin" /> : <IconCircleCheck className="size-3.5" />} value={conta} onChange={escolherConta}>
                <option value="">Aptas na conta</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SelectBtn>
              <label className="relative w-full sm:ml-auto sm:w-auto">
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar página..." aria-label="Buscar página"
                  className="h-9 w-full rounded-[8px] border border-input bg-input/30 py-1 pr-3 pl-9 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-[250px]"
                />
              </label>
            </div>
          </div>
          <Tabela
            id="paginas" columns={colunas} rows={shown} rowKey={(r) => r.id} selected={sel} onSelectedChange={setSel} barra={barra}
            empty={(
              <div className="flex flex-col items-center justify-center gap-3 text-muted-foreground">
                <IconBrandPagekit className="size-8 text-muted-foreground/50" />
                <div className="text-center">
                  <p className="text-sm font-medium">Nenhuma página encontrada</p>
                  <p className="text-xs">Tente ajustar os filtros ou criar um novo item</p>
                </div>
              </div>
            )}
          />
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/20 px-6 py-3">
            <p className="text-xs text-muted-foreground">
              Agrupe páginas ativas para alternar automaticamente em rodízio por anúncio ou por conjunto na criação de campanhas.
            </p>
            <label className="relative w-full sm:w-auto">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={buscaPool}
                onChange={(e) => setBuscaPool(e.target.value)}
                placeholder="Buscar pool..."
                aria-label="Buscar pool"
                className="h-9 w-full rounded-[8px] border border-input bg-input/30 py-1 pr-3 pl-9 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-[250px]"
              />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            {!poolsFiltrados.length ? (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 text-center text-muted-foreground">
                <IconStack2 className="size-8 text-muted-foreground/50" />
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {pools.length ? "Nenhum pool encontrado para esta busca" : "Nenhum Pool de Páginas cadastrado"}
                  </p>
                  <p className="mt-1 text-xs">
                    {pools.length ? "Ajuste a busca acima." : "Crie um pool para organizar e distribuir páginas em rodízio nas campanhas em massa."}
                  </p>
                </div>
                {canWrite && !pools.length && (
                  <Button onClick={() => setPoolModal((m) => ({ open: true, pool: null, key: m.key + 1 }))}>
                    <Plus className="mr-1.5 size-4" />
                    Criar primeiro pool
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {poolsFiltrados.map((pool) => {
                  const ativas = pool.items.filter((it) => !it.blacklisted);
                  const bloqueadas = pool.items.filter((it) => it.blacklisted);
                  return (
                    <article key={pool.id} className="flex flex-col justify-between gap-3 rounded-[12px] border border-border bg-background/60 p-4 shadow-xs">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="truncate text-sm font-semibold">{pool.name}</h2>
                            {pool.description && (
                              <p className="mt-0.5 text-xs text-muted-foreground">{pool.description}</p>
                            )}
                          </div>
                          {canWrite && (
                            <div className="flex shrink-0 items-center gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Editar ${pool.name}`}
                                onClick={() => setPoolModal((m) => ({ open: true, pool, key: m.key + 1 }))}
                                className="size-8"
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Excluir ${pool.name}`}
                                disabled={excluindoPool}
                                onClick={() => setPoolExcluir(pool)}
                                className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                              >
                                <IconTrash className="size-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`${selo} border-success/20 bg-success/10 text-success`}>
                            {ativas.length} {ativas.length === 1 ? "página ativa" : "páginas ativas"}
                          </span>
                          {bloqueadas.length > 0 && (
                            <span className={`${selo} border-destructive/30 bg-destructive/10 text-destructive`}>
                              {bloqueadas.length} na blacklist (ignorada)
                            </span>
                          )}
                        </div>

                        {pool.items.length > 0 ? (
                          <ul className="flex flex-wrap gap-1.5 pt-1">
                            {pool.items.map((it, idx) => (
                              <li
                                key={it.pageId}
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1 text-xs",
                                  it.blacklisted
                                    ? "border-destructive/30 bg-destructive/5 text-destructive line-through opacity-75"
                                    : "border-border bg-card",
                                )}
                              >
                                <span className="font-mono text-[10px] text-muted-foreground">#{idx + 1}</span>
                                <Facebook className="size-3 shrink-0 text-link" />
                                <span className="max-w-[180px] truncate">{it.name}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-muted-foreground">Nenhuma página vinculada.</p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <Confirmar
        open={conf === "buscar"} onOpenChange={(o) => !o && setConf("")} sim="Buscar via API" onSim={buscar}
        titulo="Buscar páginas via API?" texto="As páginas de todos os perfis serão importadas de novo pela API do Facebook."
      />
      <Confirmar
        open={conf === "apagar"} onOpenChange={(o) => !o && setConf("")} sim="Deletar Todas" perigo onSim={apagar}
        titulo="Deletar todas as páginas?" texto={`${nApagar} ${nApagar === 1 ? "página será removida" : "páginas serão removidas"} do AdsForge. Elas voltam no próximo Buscar via API se o perfil ainda tiver acesso.`}
      />
      <Confirmar
        open={!!poolExcluir}
        onOpenChange={(o) => !o && setPoolExcluir(null)}
        sim="Excluir Pool"
        perigo
        onSim={confirmarExcluirPool}
        titulo="Excluir Pool de Páginas?"
        texto={poolExcluir ? `O pool "${poolExcluir.name}" será removido. As páginas continuarão disponíveis normalmente.` : ""}
      />
      <PoolModal
        key={poolModal.key}
        open={poolModal.open}
        onOpenChange={(o) => setPoolModal((m) => ({ ...m, open: o }))}
        pool={poolModal.pool}
        rows={rows}
        perfis={perfis}
        onSaved={() => router.refresh()}
      />
    </section>
  );
}
