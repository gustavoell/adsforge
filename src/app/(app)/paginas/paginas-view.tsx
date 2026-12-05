"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Popover } from "@base-ui/react/popover";
import { Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type ReactElement, type ReactNode } from "react";
import { toast } from "sonner";
import { sincronizarTodas } from "@/app/(app)/contas/actions";
import { Facebook } from "@/components/app/facebook-icon";
import { Select } from "@/components/app/select";
import { Dica } from "@/components/dica";
import {
  IconBan, IconChevronDown, IconCircleCheck, IconCopy, IconExternalLink, IconEye, IconFilter, IconInfoCircle, IconLayoutGrid, IconListDetails,
  IconRefresh, IconSearch, IconTrash,
} from "@/components/icons/tabler";
import { INDISPONIVEL, SeloIndisponivel } from "@/components/indisponivel";
import { IconBrandPagekit, IconCloudDownload, IconHelpCircle, IconLayersSubtract, IconPuzzle, IconShieldLock } from "./icones";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apagarPaginas, paginasAptas } from "./actions";
import { casaApta, casaStatus, STATUS_OPCOES } from "./logica";
import { Tabela, type Coluna } from "./tabela";

export type PaginaRow = {
  id: string; fbId: string; name: string; picture: string | null; canAdvertise: boolean; ig: string | null; category: string | null;
  connectionId: string; connection: string; access: "BM" | "Perfil";
};

const selo = "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium";
// dica de duas linhas da referência: título 12/500 e explicação 12/400 logo abaixo
const dica2 = (titulo: string, texto: string) => <><p className="font-medium">{titulo}</p><p className="mt-1 opacity-70">{texto}</p></>;
// recursos da referência só no visual (Slots, Pools, Blacklist): desligados sem o atributo disabled, para a dica abrir; clique sem efeito
const off = { "aria-disabled": true, onClick: (e: { preventDefault(): void }) => e.preventDefault() } as const;
const offCls = "cursor-not-allowed opacity-50";
const aba = "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-3 text-sm font-medium transition-[color,box-shadow]";
const abaOn = "bg-primary text-primary-foreground hover:bg-primary/90";
const abaOff = "border border-input bg-input/30 shadow-xs hover:bg-input/50";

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
            <AlertDialog.Close render={<Button className={cn(perigo && "bg-red-600 text-white hover:bg-red-700")} />} onClick={onSim}>{sim}</AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

// sub-aba "Pools de Fanpages" (?tab=pools): layout da referência com tudo desligado; nada é lido nem salvo
function PoolsIndisponivel() {
  const item = "inline-flex h-8 items-center gap-2 border border-input px-3 text-sm font-medium shadow-xs";
  return (
    <div className="flex-1 px-6 py-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">Visão geral dos pools<SeloIndisponivel /></h2>
          <p className="text-sm text-muted-foreground">Compatibilidade por perfil e organização das páginas em grupos.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Visualização" className="flex">
            <Dica text={INDISPONIVEL}><button type="button" {...off} aria-pressed className={`${item} rounded-l-[8px] bg-accent ${offCls}`}><IconListDetails className="size-4" />Lista</button></Dica>
            <Dica text={INDISPONIVEL}><button type="button" {...off} aria-pressed={false} className={`${item} rounded-r-[8px] border-l-0 bg-transparent ${offCls}`}><IconLayoutGrid className="size-4" />Cards</button></Dica>
          </div>
          <Dica text={INDISPONIVEL}><Button {...off} className={`h-9 border-0 px-4 py-2 hover:bg-primary ${offCls}`}>Gerenciar Pools</Button></Dica>
        </div>
      </div>
      <div className="rounded-[16px] border border-dashed border-border bg-muted/25 px-6 py-12 text-center">
        <p className="text-base font-medium">Nenhum pool criado ainda</p>
        <p className="mt-1 text-sm text-muted-foreground">{INDISPONIVEL}</p>
        <Dica text={INDISPONIVEL}><Button {...off} className={`mt-4 h-9 border-0 px-4 py-2 hover:bg-primary ${offCls}`}>Criar pool</Button></Dica>
      </div>
    </div>
  );
}

export function PaginasView({ rows, perfis, contas, dono }: { rows: PaginaRow[]; perfis: { id: string; name: string }[]; contas: { id: string; name: string }[]; dono: boolean }) {
  const router = useRouter();
  const sp = useSearchParams();
  const pools = sp.get("tab") === "pools";
  // troca de sub-aba só na URL, como a referência (sem pedir a página de novo ao servidor)
  const irPara = (p: boolean) => window.history.pushState(null, "", p ? "?tab=pools" : window.location.pathname);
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
  const [apagando, startApagar] = useTransition();
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) =>
      (!t || `${r.name} ${r.fbId}`.toLowerCase().includes(t)) && casaStatus(status, r.canAdvertise) && (!origem || r.connectionId === origem) && casaApta(aptas, r.fbId));
  }, [rows, q, status, origem, aptas]);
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

  const buscar = () => start(async () => {
    const id = toast.loading("Importando páginas...");
    const r = await sincronizarTodas();
    if (r.ok) toast.success(r.msg, { id, duration: 5000 });
    else toast.error(r.error, { id, duration: 10000 });
    router.refresh();
  });
  const apagar = () => startApagar(async () => {
    const id = toast.loading("Removendo páginas...");
    const r = await apagarPaginas(alvoApagar);
    if (r.ok) { toast.success(`${r.apagadas} páginas removidas`, { id }); setSel([]); }
    else toast.error(r.error, { id });
    router.refresh();
  });

  const fbUrl = (r: PaginaRow) => `https://facebook.com/${r.fbId}`;
  const colunas: Coluna<PaginaRow>[] = [
    {
      id: "pagina", header: "Página", sortValue: (r) => r.name, size: 320, min: 200, max: 450,
      cell: (r) => (
        <div className="flex max-w-[320px] items-center gap-3">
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
    {
      id: "slots", header: "Slots Disponíveis", size: 170, min: 140, max: 220,
      extra: <><Dica text={INDISPONIVEL}><span aria-disabled aria-label="Extensão de Slots" tabIndex={0} className="inline-flex cursor-not-allowed text-muted-foreground"><IconInfoCircle className="size-3.5" /></span></Dica><SeloIndisponivel /></>,
      cell: () => (
        <div className={`min-w-[120px] ${offCls}`} title={INDISPONIVEL}>
          <div className="mb-1 flex items-center justify-between text-xs"><span className="font-medium tabular-nums">—</span><span className="text-muted-foreground">/ —</span></div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" />
        </div>
      ),
    },
    {
      id: "status", header: "Status", sortValue: (r) => Number(r.canAdvertise), size: 220, min: 120, max: 320,
      cell: (r) => r.canAdvertise
        ? (
          <Dica delay={300} className="max-w-[280px] text-center" text={dica2("O status desta página nunca foi verificado", "O AdsForge ainda não confirmou a saúde desta página com o Facebook. Isso não impede anunciar com ela.")}>
            <span className={`${selo} cursor-help border-muted-foreground/20 bg-muted/50 text-muted-foreground`}><IconHelpCircle className="size-3" />Não verificado</span>
          </Dica>
        )
        : <span className={`${selo} border-amber-500/20 bg-amber-500/10 text-amber-500`}><IconShieldLock className="size-3" />Sem permissão de anunciante</span>,
    },
    { id: "categoria", header: "Categoria", sortValue: (r) => r.category, size: 150, cell: (r) => <span className="text-sm text-muted-foreground">{r.category ?? "—"}</span> },
    {
      id: "acesso", header: "Tipo de Acesso", sortValue: (r) => r.access, size: 100, min: 80, max: 120,
      cell: (r) => {
        const cor = r.access === "Perfil" ? "border-purple-500/20 bg-purple-500/10 text-purple-500" : "border-blue-500/20 bg-blue-500/10 text-blue-500";
        const s = <span className={`${selo} cursor-help ${cor}`}><span className={`size-1.5 animate-pulse rounded-full ${r.access === "Perfil" ? "bg-purple-500" : "bg-blue-500"}`} />{r.access}</span>;
        // texto da dica do selo BM não foi visto na referência: sem dica
        return r.access === "Perfil" ? <Dica delay={300} className="max-w-[280px] text-center" text={dica2("Acesso via Perfil", "Acesso administrativo direto pelo seu perfil pessoal do Facebook")}>{s}</Dica> : s;
      },
    },
    {
      id: "conexao", header: "Origem / Acesso", menu: "Nome do Perfil", sortValue: (r) => r.connection, size: 200, min: 150, max: 300,
      cell: (r) => (
        <Dica delay={300} text="Perfil do Facebook que tem acesso a esta página">
          <span className="flex cursor-help items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#1877F2]/10"><Facebook className="size-3.5 text-[#1877F2]" /></span>
            <span className="text-sm break-words" title={r.connection}>{r.connection}</span>
          </span>
        </Dica>
      ),
    },
    {
      id: "origem", header: "Origem", size: 120, min: 100, max: 160,
      cell: () => (
        <Dica delay={300} text="Importada via Facebook API (pode ter limitações)">
          <span className={`${selo} cursor-help border-blue-500/20 bg-blue-500/10 text-blue-500`}><IconCloudDownload className="size-3" />API</span>
        </Dica>
      ),
    },
    { id: "pools", header: "Pools", size: 180, min: 120, max: 250, extra: <SeloIndisponivel />, cell: () => <span className="text-sm text-muted-foreground" title={INDISPONIVEL}>—</span> },
    // opcional da referência ("IG @"), escondida por padrão
    { id: "ig", header: "IG @", defaultVisible: false, sortValue: (r) => r.ig, cell: (r) => <span className="text-sm text-muted-foreground">{r.ig ?? "—"}</span> },
    {
      id: "acoes", header: "", fixa: true, size: 170,
      cell: (r) => (
        // aparece no hover da linha; fica à vista com foco por teclado ou com o popover aberto
        <div className="flex justify-end gap-1 pr-1 opacity-0 transition-opacity group-hover/linha:opacity-100 focus-within:opacity-100 has-[[data-popup-open]]:opacity-100">
          <LinkPop url={fbUrl(r)} label="Página no Facebook"><Facebook className="size-4 text-[#1877F2]" /></LinkPop>
          <LinkPop url={`https://business.facebook.com/latest/home?asset_id=${r.fbId}`} label="Página no Meta Business Suite"><IconEye className="size-4" /></LinkPop>
          <Dica text={INDISPONIVEL}><Button variant="ghost" {...off} aria-label="Pools" className={`size-8 p-0 hover:bg-transparent ${offCls}`}><IconLayersSubtract className="size-4 text-muted-foreground" /></Button></Dica>
          <Dica text={INDISPONIVEL}><Button variant="ghost" {...off} aria-label="Adicionar à Blacklist" className={`size-8 p-0 text-red-500 hover:bg-transparent hover:text-red-500 ${offCls}`}><IconBan className="size-4" /></Button></Dica>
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
        <Dica text={INDISPONIVEL}>
          <Button variant="outline" {...off} className={`h-8 gap-1.5 px-2.5 text-sm ${offCls}`}><IconLayersSubtract className="size-3.5" />Pools <span className="text-muted-foreground">({escolhidas.length})</span></Button>
        </Dica>
        <Dica text={INDISPONIVEL}>
          <Button variant="outline" {...off} className={`h-7 border-red-500/20 bg-red-500/5 px-2.5 text-xs text-red-600 hover:bg-red-500/5 hover:text-red-600 ${offCls}`}><IconBan className="mr-1 size-3" />Blacklist</Button>
        </Dica>
        <Dica text={INDISPONIVEL}>
          <Button variant="outline" {...off} className={`h-7 border-emerald-500/20 bg-emerald-500/5 px-2.5 text-xs text-emerald-600 hover:bg-emerald-500/5 hover:text-emerald-600 ${offCls}`}><IconCircleCheck className="mr-1 size-3" />Remover Blacklist</Button>
        </Dica>
        <SeloIndisponivel />
      </div>
    </div>
  );

  return (
    // altura da tela: o corpo da tabela rola dentro do cartão com o cabeçalho e os paginadores à vista (radius-2xl do AdsForge é 14, a referência usa 16)
    <section className="flex h-[calc(100svh-112px)] min-h-[480px] flex-col overflow-x-hidden rounded-[16px] border border-border bg-card shadow-sm">
      <h1 className="sr-only">Páginas</h1>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-6 py-3">
        <p className="min-w-0 text-xs text-muted-foreground">{shown.length} de {rows.length} páginas</p>
        <div className="flex flex-wrap items-center gap-2">
          {dono && (
            <Dica text="Re-importar páginas de todas as contas via API do Facebook">
              <Button variant="outline" className="h-9 gap-2 px-2.5" disabled={syncing} onClick={() => (rows.length ? setConf("buscar") : buscar())}>
                {syncing ? <Loader2 className="size-4 animate-spin" /> : <IconCloudDownload className="size-4" />}Buscar via API
              </Button>
            </Dica>
          )}
          <Dica text={INDISPONIVEL}><Button {...off} className={`h-9 gap-2 px-2.5 hover:bg-primary ${offCls}`}><IconRefresh className="size-4" />Sincronizar Slots<SeloIndisponivel /></Button></Dica>
          <Dica text={INDISPONIVEL}><Button {...off} className={`h-9 gap-2 px-2.5 hover:bg-primary ${offCls}`}><IconPuzzle className="size-4" />Baixar Extensão de Slots<SeloIndisponivel /></Button></Dica>
          {dono && rows.length > 0 && (
              <Dica text="Remover todas as páginas deste perfil">
                <Button
                  variant="outline" disabled={apagando} onClick={() => setConf("apagar")}
                  className="h-9 gap-2 border-red-500/20 px-2.5 text-red-500 hover:bg-red-500/10"
                ><IconTrash className="size-4" />Deletar Todas</Button>
              </Dica>
          )}
        </div>
      </div>
      <div className="border-b border-border px-6 py-3">
        <div role="tablist" className="flex items-center gap-2">
          <button type="button" role="tab" aria-selected={!pools} onClick={() => irPara(false)} className={cn(aba, pools ? abaOff : abaOn)}>Todas as fanpages</button>
          <button type="button" role="tab" aria-selected={pools} onClick={() => irPara(true)} className={cn(aba, pools ? abaOn : abaOff)}>Pools de Fanpages<SeloIndisponivel /></button>
        </div>
      </div>
      {pools ? <PoolsIndisponivel /> : <>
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
          <Dica text={INDISPONIVEL}>
            <Button variant="outline" {...off} aria-label="Pool de Fanpages" className={`h-9 gap-2 px-3 ${offCls}`}>
              <IconLayersSubtract className="size-3.5 text-muted-foreground" /><span className="max-w-[180px] truncate">Todas as fanpages</span><IconChevronDown className="size-3 text-muted-foreground" />
            </Button>
          </Dica>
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
      </>}
      <Confirmar
        open={conf === "buscar"} onOpenChange={(o) => !o && setConf("")} sim="Buscar via API" onSim={buscar}
        titulo="Buscar páginas via API?" texto="As páginas de todos os perfis serão importadas de novo pela API do Facebook."
      />
      <Confirmar
        open={conf === "apagar"} onOpenChange={(o) => !o && setConf("")} sim="Deletar Todas" perigo onSim={apagar}
        titulo="Deletar todas as páginas?" texto={`${nApagar} ${nApagar === 1 ? "página será removida" : "páginas serão removidas"} do AdsForge. Elas voltam no próximo Buscar via API se o perfil ainda tiver acesso.`}
      />
    </section>
  );
}
