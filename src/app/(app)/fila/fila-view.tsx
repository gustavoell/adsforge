"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { Tabs } from "@base-ui/react/tabs";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Film, Search, SquarePen, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Dica } from "@/components/dica";
import { IconAlertCircle, IconApps, IconArrowBackUp, IconBrowserCheck, IconBuildingStore, IconCheck, IconChevronDown, IconChevronRight, IconCircleDashed, IconClock, IconClockHour4, IconCopy, IconDownload, IconExternalLink, IconFileStack, IconFilter, IconFolder, IconFolders, IconHourglass, IconLayoutGrid, IconListDetails, IconLoader2, IconPhoto, IconPlayerPause, IconPlayerPlay, IconRefresh, IconSearch, IconSortDescending, IconTrash, IconUsers } from "@/components/icons/tabler";
import { IconFlame } from "@/components/icons/tabler-contas";
import { IconNote } from "@/components/icons/tabler-dashboard-fila";
import { Select } from "@/components/app/select";
import { Button, buttonVariants } from "@/components/ui/button";
import { canTrash, ERROR_KIND_LABEL, JOB_LABEL, leftActive } from "@/lib/bulk/queue";
import { copyText } from "@/lib/copy";
import { toCsv } from "@/lib/csv";
import { BID_LABEL, erroAmigavel, exportRows, falhaTotal, filtrarExport, formatDuration, horaSP, inTab, matchesWarmupFilter, norm, progressSegments, relativeTime, resumoRows, STATUS_EXPORT, TABS, type ExportItem, type FiltroExport, type TabId, type summarizeItems } from "@/lib/fila";
import { cn } from "@/lib/utils";
import { Arvore } from "./arvore";
import { backToDraft, cancelJob, itensDoLote, itensParaExportar, moverParaLixeira, restaurarLote, retryFailed, reutilizarConfig, salvarNota } from "./actions";

// resumo da config do lote para a aba Configuração do painel; a página monta a partir de bulk_jobs.config
export type FilaCfg = {
  objective: string | null; budget: number | null; campaigns: number | null; adsetsPerCampaign: number | null;
  adsPerAdset: number | null; creativeLevel: string | null; campaignsPerCreative: number | null; creatives: number | null;
};
export type FilaJob = {
  id: string; name: string; status: string; total: number; done: number; failed: number; createdAt: string; stuck: boolean;
  accounts: string; accountIds: string[]; mine: boolean; deleted: boolean; existing: boolean; bid: string | null;
  connectionIds: string[]; connectionName: string | null; connectionKind: string | null;
  levels: ReturnType<typeof summarizeItems>["levels"]; kinds: string[]; durationMs: number | null;
  budgetMode?: string | null; cfg?: FilaCfg | null; publishedAt?: string | null; endedAt?: string | null; pages?: number;
  note?: string | null; // nota interna (bulk_jobs.internal_note)
  isWarmupTest?: boolean; // lote de teste/aquecimento (bulk_jobs.is_warmup_test)
  retomaEm?: string | null; // item reagendado por limite da Meta: hora em que o worker volta a ele
};
// fbId, startedAt, act (act_… da conta), page (página do anúncio), media (criativo do item), attempts e o erro da Meta (code, subcode,
// userTitle, userMsg, raw) alimentam a árvore e o painel de detalhes; sem eles essas partes somem
export type FilaItem = {
  id: string; level: string; name: string; status: string; error: string | null; errorKind: string | null; account: string; accountId: string; parentId: string | null;
  fbId?: string | null; startedAt?: string | null; act?: string | null; page?: { id: string; name: string; picture: string | null } | null;
  media?: { id: string; name: string; kind?: string } | null; attempts?: number;
  code?: number | null; subcode?: number | null; userTitle?: string | null; userMsg?: string | null; raw?: string | null;
};
type R = { ok: true } | { ok: false; error: string };
type Ordem = "volume" | "gravidade" | "recentes" | "az";

const POR_PAGINA = 10;
const POR_PAGINA_EMBUTIDA = 3; // fila embutida no Dashboard, como na referência
const FIN = ["done", "partial", "failed"];
const ATIVO = ["queued", "running", "publishing"];

// cartão do lote como na referência: pílulas de 20px, contorno fraco, 10px/500
const Chip = ({ children }: { children: React.ReactNode }) => <span className="inline-flex h-5 items-center gap-1 rounded-full border border-border/40 bg-muted/30 px-1.5 text-[10px] font-medium text-foreground">{children}</span>;
// como na referência, terminado ou não: verde completo, amarelo em parte, vermelho nenhum
const Conta = ({ done, total }: { done: number; total: number }) => <span className={total > 0 && done === total ? "text-[#4ade80]" : done > 0 && done < total ? "text-[#fbbf24]" : done === 0 && total > 0 ? "text-destructive" : undefined}>{done}/{total}</span>;
// por estado, como o mapa da referência: ícone, cor (ícone e selo) e borda esquerda do cartão; os que estão rodando giram
const ESTADO: Record<string, [React.ComponentType<{ className?: string }>, string, string]> = {
  queued: [IconHourglass, "text-[#fbbf24]", "border-l-amber-400"], running: [IconLoader2, "text-primary", "border-l-blue-500"],
  publishing: [IconLoader2, "text-blue-500 dark:text-blue-400", "border-l-blue-400"], done: [IconCheck, "text-[#4ade80]", "border-l-[#4ade80]"],
  partial: [IconAlertCircle, "text-[#fbbf24]", "border-l-yellow-500"], failed: [X, "text-red-400", "border-l-red-500"],
  canceled: [IconPlayerPause, "text-gray-500 dark:text-gray-400", "border-l-gray-400"], draft: [IconCircleDashed, "text-gray-400 dark:text-gray-500", "border-l-gray-300"],
};
// origem do erro por classe, como na referência ("invalido" é a chave antiga de Unknown); "Gravidade" põe a mais grave primeiro.
// Cascata fica sem origem e fora da gravidade: a causa é a falha do item pai, que já tem a classe dela
const ORIGEM: Record<string, string> = {
  checkpoint: "client_infra", app_dev: "client_infra", conta_desativada: "client_infra", pagina_permissao: "client_infra", pagamento: "client_infra",
  limite_conta: "client_infra", conexao: "client_infra", permissao: "client_infra", limite: "facebook", temporario: "facebook", politica: "facebook",
  infra: "adsforge", outro: "adsforge", invalido: "adsforge",
};
const PESO: Record<string, number> = { adsforge: 3, facebook: 2, client_infra: 1 };
const gravidade = (j: FilaJob) => Math.max(0, ...j.kinds.map((k) => PESO[ORIGEM[k]] ?? 0));

// rótulos e cores da referência (número da fila em branco)
const STATS = [
  { key: "queued", label: "Anúncios na Fila", icon: IconClock, box: "text-[#fbbf24]", num: "text-foreground" },
  { key: "running", label: "Anúncios Processando", icon: IconPlayerPlay, box: "text-[#38bdf8]", num: "text-[#38bdf8]" },
  { key: "done", label: "Anúncios Criados", icon: IconCheck, box: "text-[#4ade80]", num: "text-[#4ade80]" },
  { key: "failed", label: "Anúncios com Falha", icon: X, box: "text-red-500", num: "text-red-500" },
] as const;

// filtros da referência; o AdsForge não tem campanha de catálogo, então "Catálogo + …" nunca casa
const TIPOS: [string, string][] = [["catalogo-abo", "Catálogo + ABO"], ["catalogo-cbo", "Catálogo + CBO"], ["normal-abo", "Normal + ABO"], ["normal-cbo", "Normal + CBO"]];
const LANCES = Object.entries(BID_LABEL).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
// "Catalog Failed" em 5º como na referência; nunca casa (o AdsForge não tem campanha de catálogo), como "Catálogo + …" no Tipo
const CLASSES = Object.entries(ERROR_KIND_LABEL);
CLASSES.splice(4, 0, ["catalogo", "Catalog Failed"]);
const ORDENS: [Ordem, string, string][] = [["volume", "Volume (padrão)", "Volume"], ["gravidade", "Gravidade", "Gravidade"], ["recentes", "Mais recentes primeiro", "Mais recentes"], ["az", "Alfabética", "A→Z"]];
const CONFIRMA = {
  lixeira: { titulo: "Mover para a lixeira?", texto: "O registro será ocultado da lista mas continuará no histórico para auditoria. Você pode restaurar depois pela aba Lixeira. Campanhas/anúncios já criados no Facebook não serão afetados.", nao: "Cancelar", sim: "Remover" },
  repetir: { titulo: "Repetir os itens com falha?", texto: "Os anúncios que já foram publicados não serão criados de novo. Só os itens com falha e os que ficaram pendentes voltam para a fila, e a publicação usa o orçamento configurado.", nao: "Voltar", sim: "Sim, repetir" },
  reutilizar: { titulo: "Reutilizar configuração?", texto: "A configuração desta fila será carregada no wizard de criação de campanha. Você poderá revisar e alterar antes de criar.", nao: "Cancelar", sim: "Sim, reutilizar" },
  // sem a frase das trocas adiadas de vídeo/imagem da referência: o AdsForge não tem essa função
  cancelar: { titulo: "Cancelar processamento?", texto: "Os itens já criados no Facebook serão mantidos, mas os itens pendentes não serão processados. Essa ação não pode ser desfeita.", nao: "Voltar", sim: "Sim, cancelar fila" },
} as const;
const STATUS_PAINEL: Record<string, [string, string]> = {
  draft: ["Rascunho", "bg-muted text-muted-foreground"], publishing: ["Submetendo", "bg-blue-500/10 text-blue-400"], queued: ["Na fila", "bg-[#fbbf24]/10 text-[#fbbf24]"],
  running: ["Processando", "bg-primary/10 text-primary"], done: ["Concluída", "bg-[#4ade80]/10 text-[#4ade80]"], partial: ["Concluída", "bg-[#4ade80]/10 text-[#4ade80]"],
  // "Falha Total" também aparece como Concluída no painel da referência ("Falhou" lá é falha do lote inteiro, que o AdsForge não tem)
  failed: ["Concluída", "bg-[#4ade80]/10 text-[#4ade80]"], canceled: ["Cancelada", "bg-muted text-muted-foreground"],
};
const PONTO: Record<string, string> = { done: "bg-[#4ade80]", failed: "bg-destructive", running: "bg-primary animate-pulse", pending: "bg-[#fbbf24]" };
const ABAS = [["resumo", "Resumo"], ["config", "Configuração"], ["itens", "Itens"], ["erros", "Erros"]] as const;
const FILTROS_ITENS = [["todos", "Todos"], ["falhas", "Só falhas"], ["sucesso", "Só sucesso"], ["cascata", "Cascata"]] as const;

// gatilho = botão outline sm da referência; caixa = fundo do popover, sombra md, entra e sai em 150 ms
const gatilho = "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-[8px] border border-border bg-background px-2.5 text-xs font-medium shadow-xs outline-none transition-[color,box-shadow] hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border-input dark:bg-input/30 dark:hover:bg-input/50";
// menu aberto: a referência (Radix, modal) bloqueia o ponteiro fora do menu e o gatilho perde o hover; clicar nele fecha pelo clique fora
const menuAberto = "data-[popup-open]:pointer-events-none";
const caixa = "origin-[var(--transform-origin)] rounded-[8px] border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0";
const opcao = "flex cursor-pointer select-none items-center gap-2 rounded-[6px] py-1.5 text-xs outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground";
const contador = "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-primary-foreground";
// botões de ícone do cartão: ghost de 32px (40px no celular)
const icone = "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-sm font-medium outline-none transition-[color,box-shadow] hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 sm:size-8 dark:hover:bg-accent/50";
const selo = "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-border bg-background px-2 py-0.5 text-xs font-normal text-foreground";
const vazioBox = "rounded-md border border-muted bg-muted/40 px-3 py-4 text-center text-sm text-muted-foreground";
const nivelTag = "rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground";

const falhasTxt = (n: number) => `${n} ${n === 1 ? "falha" : "falhas"}`;
const IconeMidia = ({ kind }: { kind?: string }) => (kind === "video" ? <Film className="size-4 shrink-0 text-muted-foreground" /> : <IconPhoto className="size-4 shrink-0 text-muted-foreground" />);
const dataHora = (t: string | number) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" }).format(new Date(t));
function baixarCsv(items: ExportItem[], nome: string) {
  baixar(toCsv(exportRows(items)), nome);
}
function baixar(csv: string, nome: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: nome }).click();
  URL.revokeObjectURL(url);
}
// números da paginação: até 5 páginas todas; senão 1, vizinhas da atual e a última, com reticências (0) entre elas
function paginas(p: number, n: number): number[] {
  if (n <= 5) return Array.from({ length: n }, (_, i) => i + 1);
  const r = p > 3 ? [1, 0] : [1];
  for (let i = Math.max(2, p - 1); i <= Math.min(n - 1, p + 1); i++) r.push(i);
  return [...r, ...(p < n - 2 ? [0] : []), n];
}

// embutida: a mesma lista no fim do Dashboard (sem contadores, abas, busca, Tipo, Lance e Perfis; 3 por página; some sem lotes)
export function FilaView({ jobs, openId, items, canWrite, kpis, connections, now, embutida = false, initialShowWarmup = false }: {
  jobs: FilaJob[]; openId: string | null; items: FilaItem[]; canWrite: boolean; kpis: { queued: number; running: number; done: number; failed: number };
  connections: { id: string; name: string }[]; now: number; embutida?: boolean; initialShowWarmup?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("todos");
  const [q, setQ] = useState("");
  const [tipos, setTipos] = useState<string[]>([]);
  const [lances, setLances] = useState<string[]>([]);
  const [erros, setErros] = useState<string[]>([]);
  const [perfis, setPerfis] = useState<string[]>([]);
  const [mostrarTestes, setMostrarTestes] = useState(() => initialShowWarmup || (!!openId && jobs.some((j) => j.id === openId && j.isWarmupTest)));
  const [ordem, setOrdem] = useState<Ordem>("recentes"); // padrão da referência ("temporal")
  // lotes abertos: abrem e fecham na hora (sem recarregar a página), vários ao mesmo tempo, como na referência
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set(openId ? [openId] : []));
  const [itensDe, setItensDe] = useState<Record<string, FilaItem[]>>(() => (openId ? { [openId]: items } : {}));
  // o Next guarda esta tela ao sair; ao voltar de "Criar Campanha" com ?job=, abre o lote novo mesmo assim
  const [visto, setVisto] = useState({ openId, items });
  if (visto.openId !== openId || visto.items !== items) {
    setVisto({ openId, items });
    if (openId) {
      if (visto.openId !== openId) {
        setAbertos((a) => new Set(a).add(openId));
        if (jobs.some((j) => j.id === openId && j.isWarmupTest)) setMostrarTestes(true);
      }
      setItensDe((m) => ({ ...m, [openId]: items }));
    }
  }
  // painel e confirmação guardam o último lote para o conteúdo não sumir durante a animação de saída
  const [painel, setPainel] = useState({ id: "", aberto: false, aba: "resumo", filtro: "todos" });
  const [conf, setConf] = useState<{ tipo: keyof typeof CONFIRMA; id: string; aberto: boolean }>({ tipo: "lixeira", id: "", aberto: false });
  // lotes que esta tela viu sair da fila/processamento: relidos uma última vez (o retrato guardado é de antes do fim)
  const [antes, setAntes] = useState({ jobs, saiu: [] as string[] });
  if (antes.jobs !== jobs) setAntes({ jobs, saiu: leftActive(antes.jobs, jobs) });
  // "N new" como na referência: cada página exibida soma os terminados que esta aba ainda não tinha mostrado (inclusive na carga);
  // o clique zera o número sem esquecer os vistos; só Todos volta sem selo (lá vem do cache; as outras abas recontam a cada visita, medido)
  const [novos, setNovos] = useState({ vistos: new Set<string>() as ReadonlySet<string>, n: 0, calar: false });
  // relógio de 1 s para "Processando há" enquanto há lote rodando (o servidor só manda a hora a cada atualização)
  const [tique, setTique] = useState<number | null>(null);
  const rodandoAgora = jobs.some((j) => ["running", "publishing"].includes(j.status) && !j.deleted);
  useEffect(() => {
    if (!rodandoAgora) return;
    const t = setInterval(() => setTique(Date.now()), 1000);
    return () => clearInterval(t);
  }, [rodandoAgora]);
  const relogio = Math.max(now, tique ?? 0);
  const [rodando, setRodando] = useState<ReadonlySet<string>>(new Set());
  const [busy, start] = useTransition();

  const marcar = (chave: string, on: boolean) => setRodando((s) => { const n = new Set(s); if (on) n.add(chave); else n.delete(chave); return n; });
  // id fixo: o recarregamento automático não empilha o mesmo erro
  const carregar = (id: string) => void itensDoLote(id).then((r) => { if (r.ok) setItensDe((m) => ({ ...m, [id]: r.items })); else toast.error(r.error, { id: `itens-${id}` }); });
  // abrir sempre relê (mostrando o guardado enquanto chega): o cartão recolhido enquanto o lote rodava guardou um retrato velho
  const alternar = (id: string) => {
    const abrir = !abertos.has(id);
    setAbertos((a) => { const n = new Set(a); if (abrir) n.add(id); else n.delete(id); return n; });
    if (abrir) carregar(id);
  };
  const abrirPainel = (id: string) => { setPainel({ id, aberto: true, aba: "resumo", filtro: "todos" }); carregar(id); };
  // a página se atualiza sozinha enquanto há lote rodando: a árvore aberta e o painel acompanham, e releem quando o lote sai da fila
  useEffect(() => {
    const ids = new Set(abertos);
    if (painel.aberto) ids.add(painel.id);
    for (const id of ids) if (antes.saiu.includes(id) || ATIVO.includes(jobs.find((j) => j.id === id)?.status ?? "")) carregar(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando chegam dados novos do servidor
  }, [jobs]);

  // "(N registros)" conta a aba depois de busca, Tipo, Lance e Perfis: na referência a Classe de erro filtra só a lista (no cliente)
  const warmupCount = useMemo(() => jobs.filter((j) => inTab(j.status, tab, j.deleted) && j.isWarmupTest).length, [jobs, tab]);
  const semClasse = useMemo(() => {
    const termos = norm(q.trim()).split(/\s+/).filter(Boolean);
    return jobs.filter((j) => {
      const texto = norm(`${j.name} ${j.note ?? ""} ${j.accounts} ${j.id} ${j.connectionName ?? ""} ${j.budgetMode ?? ""} ${j.bid ?? ""} ${j.bid ? BID_LABEL[j.bid] ?? "" : ""}`);
      return inTab(j.status, tab, j.deleted)
        && matchesWarmupFilter(j.isWarmupTest, mostrarTestes)
        && termos.every((t) => texto.includes(t))
        && (!tipos.length || tipos.includes(`normal-${(j.budgetMode ?? "").toLowerCase()}`))
        && (!lances.length || lances.includes(j.bid ?? ""))
        && (!perfis.length || perfis.some((c) => j.connectionIds.includes(c)));
    });
  }, [jobs, tab, q, tipos, lances, perfis, mostrarTestes]);
  const shown = useMemo(() => {
    const l = semClasse.filter((j) => !erros.length || erros.some((k) => j.kinds.includes(k)));
    // vem do servidor do mais novo para o mais antigo; o sort é estável, então empates ficam nessa ordem
    if (ordem === "volume") return [...l].sort((a, b) => b.failed - a.failed);
    if (ordem === "gravidade") return [...l].sort((a, b) => gravidade(b) - gravidade(a));
    if (ordem === "az") return [...l].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    return l;
  }, [semClasse, erros, ordem]);

  // 10 por página; trocar aba, busca, filtro ou ordem volta à 1ª
  const filtros = JSON.stringify([tab, q, tipos, lances, erros, perfis, mostrarTestes, ordem]);
  const [pag, setPag] = useState({ filtros, n: 1 });
  const porPagina = embutida ? POR_PAGINA_EMBUTIDA : POR_PAGINA;
  const totalPag = Math.max(1, Math.ceil(shown.length / porPagina));
  const pagina = Math.min(pag.filtros === filtros ? pag.n : 1, totalPag);
  // como na referência, cada página monta a lista de novo: os cartões abertos fecham
  const irPara = (n: number) => { setAbertos(new Set()); setPag({ filtros, n }); };
  const visiveis = shown.slice((pagina - 1) * porPagina, pagina * porPagina);
  const naoVistos = visiveis.filter((j) => FIN.includes(j.status) && !j.deleted && !novos.vistos.has(j.id)).map((j) => j.id);
  if (naoVistos.length || novos.calar) setNovos({ vistos: new Set([...novos.vistos, ...naoVistos]), n: novos.calar ? novos.n : novos.n + naoVistos.length, calar: false });
  const ativos = jobs.filter((j) => ATIVO.includes(j.status) && !j.deleted).length;

  const [exportOpen, setExportOpen] = useState(false);
  const [nota, setNota] = useState({ id: "", aberto: false });
  const exportarFila = async (j: FilaJob) => {
    marcar(`exportar:${j.id}`, true);
    const r = await itensParaExportar([j.id]).catch(() => null);
    marcar(`exportar:${j.id}`, false);
    if (!r?.ok) return void toast.error("Falha ao exportar a fila");
    baixarCsv(r.items, `fila-${j.id.slice(0, 8)}.csv`);
    toast.success("CSV da fila gerado");
  };
  const acao = async (chave: string, run: () => Promise<R>, falha: string, ok: () => void) => {
    marcar(chave, true);
    const r = await run().catch((): R => ({ ok: false, error: "Falha inesperada." }));
    marcar(chave, false);
    if (r.ok) ok(); else toast.error(falha, { description: r.error });
    router.refresh();
  };
  const restaurar = (id: string) => void acao(`restaurar:${id}`, () => restaurarLote(id), "Erro ao restaurar", () => (jobs.find((j) => j.id === id)?.status === "draft"
    ? toast.success("Rascunho restaurado", { description: "Abra o rascunho para continuar editando e enviar a fila." })
    : toast.success("Registro restaurado")));
  const pedir = (tipo: keyof typeof CONFIRMA, id: string) => setConf({ tipo, id, aberto: true });
  const confirmar = () => {
    const { tipo, id } = conf;
    if (tipo === "reutilizar") start(async () => {
      const r = await reutilizarConfig(id).catch(() => ({ ok: false as const, error: "Falha inesperada." }));
      if (r.ok) router.push(`/criar-campanha?rascunho=${r.id}`); else toast.error(r.error);
    });
    else if (tipo === "repetir") void acao(`repetir:${id}`, () => retryFailed(id), "Erro ao repetir", () => toast.success("Itens com falha serão repetidos"));
    else if (tipo === "cancelar") void acao(`cancelar:${id}`, () => cancelJob(id), "Erro ao cancelar", () => toast.success("Processamento cancelado"));
    else void acao(`lixeira:${id}`, () => moverParaLixeira(id), "Erro ao mover para a lixeira", () => toast.success("Movido para a lixeira", { action: { label: "Desfazer", onClick: () => restaurar(id) } }));
  };

  const filtrando = !!q.trim() || tipos.length + lances.length + erros.length + perfis.length > 0 || mostrarTestes;
  const limpar = () => { setQ(""); setTipos([]); setLances([]); setErros([]); setPerfis([]); setMostrarTestes(false); };
  const jobPainel = jobs.find((j) => j.id === painel.id);
  const c = CONFIRMA[conf.tipo];

  // cartão da lista: cabeçalho, filtros e lotes separados por 24px
  const lista = (
      <section className={cn("flex flex-col gap-6 overflow-hidden rounded-[14px] border border-border/50 bg-card/30 py-6 shadow-sm backdrop-blur-sm", !embutida && "mt-10")}>
        <div className="flex items-center justify-between gap-2 px-6 pb-5">
          <span className="flex flex-wrap items-center gap-2 text-base font-semibold">
            <IconHourglass className={cn("size-4", ativos > 0 && !embutida ? "text-primary" : "text-muted-foreground")} />
            {embutida && "Fila de Processamento"}
            {ativos > 0 && !embutida && <span className="ml-1 inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-transparent bg-primary px-1.5 py-0 text-[10px] font-medium text-primary-foreground">{ativos} {ativos > 1 ? "ativos" : "ativo"}</span>}
            {/* textos fixos em inglês, como na referência */}
            {novos.n > 0 && (
              <button type="button" className="ml-1 cursor-pointer" title="Click to dismiss" aria-label={`${novos.n} bulk${novos.n === 1 ? "" : "s"} just completed`} onClick={() => setNovos((s) => ({ ...s, n: 0 }))}>
                <span className="inline-flex animate-pulse items-center gap-1 rounded-full border border-[#4ade80]/50 bg-[#4ade80]/10 px-1.5 text-[10px] font-medium text-[#4ade80]"><IconCheck className="size-3" />{novos.n} new</span>
              </button>
            )}
            {semClasse.length > 0 && <span className="ml-2 text-xs font-normal text-muted-foreground">({semClasse.length} {semClasse.length === 1 ? "registro" : "registros"})</span>}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" className="h-8 gap-1 border-0 px-2.5 text-xs font-medium" title="Exportar itens com falha como CSV" aria-label="Exportar itens com falha como CSV" onClick={() => setExportOpen(true)}>
              <IconDownload className="size-4" /><span className="hidden sm:inline">Exportar CSV</span>
            </Button>
            <Button variant="ghost" className="size-8 border-0 p-0" aria-label="Atualizar fila" disabled={busy} onClick={() => start(() => router.refresh())}><IconRefresh className={cn("size-4", busy && "animate-spin")} /></Button>
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-2 px-6 pb-3">
          {!embutida && <>
          <label className="relative w-full sm:w-[280px]">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: cat abo bid, nome, perfil, conta..."
              className="h-7 w-full rounded-[8px] border border-input bg-transparent py-1 pl-9 pr-3 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30" />
          </label>
          <FiltroMenu rotulo="Tipo" opcoes={TIPOS} marcados={tipos} onChange={setTipos} />
          <FiltroMenu rotulo="Lance" opcoes={LANCES} marcados={lances} onChange={setLances} />
          </>}
          <FiltroMenu rotulo="Classe de erro" aria="Filtrar por classe de erro" icone={<IconFilter className="size-3.5" />} quadrado opcoes={CLASSES} marcados={erros} onChange={setErros} />
          {erros.map((k) => (
            <button key={k} type="button" title="Clique para remover" onClick={() => setErros(erros.filter((x) => x !== k))} className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-2 text-[11px] font-medium text-primary">
              {ERROR_KIND_LABEL[k] ?? k}<X className="size-3" />
            </button>
          ))}
          {!embutida && connections.length > 0 && <FiltroPerfis perfis={connections} marcados={perfis} onChange={setPerfis} />}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={mostrarTestes}
            onClick={() => setMostrarTestes((v) => !v)}
            className={cn("h-7 gap-1.5 px-3 text-xs", mostrarTestes && "border-primary/40 bg-primary/10 text-primary")}
          >
            <span className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded border", mostrarTestes ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>
              {mostrarTestes && <Check className="size-2.5" />}
            </span>
            Mostrar testes/aquecimentos
            {warmupCount > 0 && <span className="rounded-full bg-muted px-1.5 text-[10px] font-medium text-muted-foreground">{warmupCount}</span>}
          </Button>
          {filtrando && <Button variant="ghost" size="sm" className="h-7 gap-1.5 border-0 px-2.5 text-xs text-muted-foreground hover:text-foreground" onClick={limpar}><X className="size-3.5" />Limpar filtros</Button>}
          <div className="ml-auto">
            <Menu.Root>
              <Menu.Trigger aria-label="Ordenar fila" className={cn(gatilho, menuAberto, "gap-1")}><IconSortDescending className="size-3.5" />{ORDENS.find((o) => o[0] === ordem)?.[2]}</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
                  <Menu.Popup className={cn(caixa, "w-40")}>
                    <Menu.RadioGroup value={ordem} onValueChange={(v) => setOrdem(v as Ordem)}>
                      {ORDENS.map(([v, l]) => (
                        <Menu.RadioItem key={v} value={v} closeOnClick className={cn(opcao, "px-2")}>
                          <span className={cn("inline-flex size-3.5 shrink-0 rounded-full", ordem === v ? "bg-primary" : "bg-transparent")} />{l}
                        </Menu.RadioItem>
                      ))}
                    </Menu.RadioGroup>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </div>
        </div>

        <div className="px-6">
          {!shown.length ? (
            <div className="py-8 text-center text-muted-foreground">
              <IconCircleDashed className="mx-auto mb-2 size-8 opacity-50" />
              <p className="text-sm">{tab === "lixeira" ? "A lixeira está vazia" : "Nenhum processamento em andamento"}</p>
              <p className="mt-1 text-xs">{tab === "lixeira" ? "Itens movidos para a lixeira ficam aqui para auditoria. Restaure quando precisar." : "Ao criar campanhas em lote, o progresso aparecerá aqui"}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {visiveis.map((j) => {
                const seg = progressSegments(j.done, j.failed, j.total);
                const w = canWrite && j.mine;
                const isOpen = abertos.has(j.id);
                const L = j.levels;
                const fin = FIN.includes(j.status);
                const processado = j.durationMs !== null && fin;
                const naFila = j.status === "queued";
                // desde a publicação: o rascunho pode ter nascido dias antes (lote antigo sem publishing_at usa a criação)
                const desde = formatDuration(relogio - Date.parse(j.publishedAt ?? j.createdAt));
                // mini-selos C/CJ/A: o que não foi criado em cada nível de um lote terminado
                const falhou = { C: fin ? L.campaign.total - L.campaign.done : 0, CJ: fin ? L.adset.total - L.adset.done : 0, A: fin ? L.ad.total - L.ad.done : 0 };
                // nenhum anúncio criado é "Falha Total" na referência, mesmo com campanhas criadas (o banco grava "partial")
                const st = falhaTotal(j.status, L.ad) ? "failed" : j.status;
                const [Icone, tom, borda] = ESTADO[st] ?? ESTADO.canceled;
                const cancelando = rodando.has(`cancelar:${j.id}`);
                return (
                  <article key={j.id} aria-labelledby={`job-name-${j.id}`} aria-describedby={`job-status-${j.id}`} className={cn("rounded-[14px] border border-l-[3px] border-border/50 bg-card/50 p-5 backdrop-blur-sm transition-all", borda, ATIVO.includes(j.status) && "ring-1 ring-primary/15 shadow-sm")}>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Icone className={cn("size-4", tom, Icone === IconLoader2 && "animate-spin")} />
                      {/* na fila: dica de por que espera (um envio por perfil de cada vez), como na referência */}
                      <Dica text={naFila ? "Envios do mesmo perfil rodam um de cada vez para proteger sua conta no Facebook." : undefined}>
                        <span id={`job-status-${j.id}`} className={cn("inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium", tom, naFila && "cursor-help")}>{JOB_LABEL[st] ?? st}</span>
                      </Dica>
                      {j.isWarmupTest && (
                        <span className="inline-flex h-5 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 text-[10px] font-medium text-amber-500">
                          <IconFlame className="size-3" />Teste/Aquecimento
                        </span>
                      )}
                      {j.connectionName && (
                        <span className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
                          <span className="grid size-4 place-items-center rounded-full border border-primary/20 bg-primary/10 text-[8px] font-semibold uppercase leading-none text-primary">{j.connectionName.slice(0, 1)}</span>
                          {j.connectionName}
                        </span>
                      )}
                      {/* como na referência: só o chip do App (dica com o App usado); perfil e usuário do sistema não ganham chip */}
                      {j.connectionKind === "app" && (
                        <Dica side="top" text={<><p className="text-xs font-semibold">Facebook App utilizado neste job:</p><div className="mt-1 flex items-center gap-1.5"><span className="inline-block size-1.5 shrink-0 rounded-full bg-[#4ade80]" /><span className="font-mono text-[10px]">{j.connectionName}</span></div></>}>
                          <span className="inline-flex h-5 cursor-help items-center gap-1 rounded-full border border-violet-800 bg-violet-500/10 px-1.5 text-[10px] font-medium text-violet-400">
                            <IconApps className="size-3" /><span className="hidden sm:inline">App</span>
                          </span>
                        </Dica>
                      )}
                      <div className="mt-3 flex flex-col gap-2 border-t border-border/30 pt-3 max-sm:order-last max-sm:w-full sm:mt-0 sm:ml-auto sm:w-auto sm:flex-row sm:items-center sm:gap-1 sm:border-t-0 sm:pt-0">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <button type="button" title="Copiar short ID" aria-label="Copiar short ID" onClick={() => void copyText(j.id.slice(0, 8), "Short ID copiado!", { duration: 1500 })} className="h-auto cursor-pointer px-2 py-1 font-mono transition-colors hover:text-foreground"># {j.id.slice(0, 8)}</button>
                          {j.status === "running" || j.status === "publishing" ? (
                            <span className="flex items-center gap-0.5"><IconClockHour4 className="size-3.5" />Processando há {desde}</span>
                          ) : !naFila && (
                            <span className="flex flex-wrap items-center gap-1">
                              <IconClockHour4 className="size-3.5" />
                              {processado && <span className="font-medium">Processado em {formatDuration(j.durationMs!)}</span>}
                              <span className={processado ? "whitespace-nowrap text-[10px] text-muted-foreground/60" : "font-medium"}>{processado ? "· " : ""}{relativeTime(j.publishedAt ?? j.createdAt, now)}</span>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {w && !j.deleted && (
                            <Dica text={j.note ? "Editar nota interna" : "Adicionar nota interna"}>
                              <button type="button" aria-label={j.note ? "Editar nota interna" : "Adicionar nota interna"} onClick={() => setNota({ id: j.id, aberto: true })} className={cn(icone, "text-muted-foreground hover:text-foreground")}><IconNote className="size-4" /></button>
                            </Dica>
                          )}
                          {w && j.stuck && <ActionButton run={backToDraft.bind(null, j.id)} confirmText="Apagar os itens deste lote e voltar a rascunho?">Voltar a rascunho</ActionButton>}
                          {j.status !== "draft" && (
                            <Dica text="Ver detalhes da fila">
                              <button type="button" aria-label="Ver detalhes da fila" onClick={() => abrirPainel(j.id)} className={cn(icone, "text-muted-foreground hover:text-primary")}><IconListDetails className="size-4" /></button>
                            </Dica>
                          )}
                          {/* mesmas classes da referência (outline + borda azul); no escuro as do outline prevalecem, como lá */}
                          {w && j.status === "draft" && !j.deleted && (
                            <Dica text="Continuar edição">
                              <Link href={`/criar-campanha?rascunho=${j.id}`} aria-label="Continuar edição" className={cn(buttonVariants({ variant: "outline", size: "icon" }), "size-10 border-primary/40 text-primary hover:bg-primary/10 hover:text-primary sm:size-8")}><SquarePen className="size-4" /></Link>
                            </Dica>
                          )}
                          {w && !j.deleted && j.status !== "draft" && (
                            <Dica text="Reutilizar configuração">
                              <button type="button" aria-label="Reutilizar configuração" disabled={busy} onClick={() => pedir("reutilizar", j.id)} className={cn(icone, "text-muted-foreground hover:text-primary")}><IconArrowBackUp className="size-4" /></button>
                            </Dica>
                          )}
                          {w && ["queued", "running"].includes(j.status) && (
                            <Dica text="Cancelar">
                              <button type="button" aria-label="Cancelar" disabled={cancelando} onClick={() => pedir("cancelar", j.id)} className={cn(icone, "hover:text-accent-foreground")}>
                                {cancelando ? <IconLoader2 className="size-4 animate-spin" /> : <IconPlayerPause className="size-4" />}
                              </button>
                            </Dica>
                          )}
                          {w && !j.deleted && j.failed > 0 && fin && (
                            <Dica text="Repetir itens com falha">
                              <button type="button" aria-label="Repetir itens com falha" disabled={rodando.has(`repetir:${j.id}`)} onClick={() => pedir("repetir", j.id)} className={cn(icone, "hover:text-accent-foreground")}>
                                {rodando.has(`repetir:${j.id}`) ? <IconLoader2 className="size-4 animate-spin" /> : <IconRefresh className="size-4" />}
                              </button>
                            </Dica>
                          )}
                          {w && !j.deleted && canTrash(j.status) && (
                            <button type="button" aria-label="Remover" disabled={rodando.has(`lixeira:${j.id}`)} onClick={() => pedir("lixeira", j.id)} className={cn(icone, "text-muted-foreground hover:text-red-600")}>
                              {rodando.has(`lixeira:${j.id}`) ? <IconLoader2 className="size-4 animate-spin" /> : <IconTrash className="size-4" />}
                            </button>
                          )}
                          {/* como na referência: o texto passa da caixa de 32px, centrado */}
                          {w && j.deleted && (
                            <button type="button" aria-label="Restaurar" disabled={rodando.has(`restaurar:${j.id}`)} onClick={() => restaurar(j.id)} className={cn(icone, "text-[#4ade80] hover:text-[#4ade80]/70")}>
                              {rodando.has(`restaurar:${j.id}`) ? <IconLoader2 className="size-4 animate-spin" /> : <span className="text-xs font-medium">Restaurar</span>}
                            </button>
                          )}
                          {j.status !== "draft" && (
                            <button type="button" aria-label={isOpen ? "Recolher detalhes da fila" : "Expandir detalhes da fila"} aria-expanded={isOpen} onClick={() => alternar(j.id)} className={cn(icone, "hover:text-accent-foreground")}>
                              {isOpen ? <IconChevronDown className="size-4" /> : <IconChevronRight className="size-4" />}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* nome da campanha (o servidor grava no lote ao publicar), contagens, pílulas e progresso como na referência */}
                    <Nome texto={j.name} linhas={4} id={`job-name-${j.id}`} className="text-sm font-semibold sm:text-base" />
                    {j.note && <p className="mt-1 text-xs text-muted-foreground italic break-words whitespace-pre-wrap">{j.note}</p>}
                    {j.status === "draft" && !j.deleted && (
                      <div className="mt-4 flex items-center gap-3 rounded-lg border border-gray-300/50 bg-gray-50/80 px-4 py-3 dark:border-gray-700/50 dark:bg-gray-950/30">
                        <IconCircleDashed className="size-5 shrink-0 text-gray-500 dark:text-gray-400" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Rascunho</p>
                          <p className="mt-0.5 text-xs text-gray-600/80 dark:text-gray-400/70">Configuração incompleta: finalize e envie para processamento</p>
                        </div>
                        {w && <Link href={`/criar-campanha?rascunho=${j.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 shrink-0 gap-1.5 border-primary/40 px-2.5 text-xs text-primary hover:bg-primary/10")}><SquarePen className="mr-1 size-3" />Continuar editando</Link>}
                      </div>
                    )}
                    {j.status !== "draft" && (
                      <>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground sm:gap-3 sm:text-xs">
                          <span className="whitespace-nowrap">{naFila ? `${j.total} itens · aguardando` : `${j.done + j.failed}/${j.total} itens`}</span>
                          {j.done > 0 && <span className="flex items-center gap-0.5 whitespace-nowrap text-[#4ade80]"><IconCheck className="size-3.5" /> {j.done} sucesso</span>}
                          {j.failed > 0 && (
                            <span className="flex items-center gap-1.5 text-red-400">
                              <X className="size-3.5" /> {falhasTxt(j.failed)}
                              {falhou.C + falhou.CJ + falhou.A > 0 && (
                                <span className="flex items-center gap-1 text-[10px] font-normal sm:text-[9px]">
                                  {falhou.C > 0 && <span className="rounded bg-cyan-500/20 px-1 text-cyan-400">{falhou.C}C</span>}
                                  {falhou.CJ > 0 && <span className="rounded bg-orange-500/20 px-1 text-orange-400">{falhou.CJ}CJ</span>}
                                  {falhou.A > 0 && <span className="rounded bg-purple-500/20 px-1 text-purple-400">{falhou.A}A</span>}
                                </span>
                              )}
                            </span>
                          )}
                          {naFila && <span className="whitespace-nowrap text-[#fbbf24]">Na fila há {relativeTime(j.publishedAt ?? j.createdAt, now).replace(/^há /, "")}</span>}
                          {j.retomaEm && <span className="flex items-center gap-1 whitespace-nowrap text-[#fbbf24]"><IconClockHour4 className="size-3.5" />Aguardando liberação da Meta · retoma às {horaSP(j.retomaEm)}</span>}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Chip><IconBuildingStore className="size-3 text-[#4ade80]" /><span className="text-foreground">{j.accountIds.length}</span><span> {j.accountIds.length === 1 ? "conta" : "contas"}</span></Chip>
                          {/* "pages" em inglês fixo, como na referência */}
                          {(j.pages ?? 0) > 1 && <Chip><IconFileStack className="size-3 text-pink-600 dark:text-pink-400" /><span className="text-foreground">{j.pages}</span> pages</Chip>}
                          <Chip><IconFolder className="size-3 text-primary" /><Conta done={L.campaign.done} total={L.campaign.total} /> {L.campaign.total === 1 ? "campanha" : "campanhas"}</Chip>
                          <Chip><IconLayoutGrid className="size-3 text-orange-400" /><Conta done={L.adset.done} total={L.adset.total} /> {L.adset.total === 1 ? "conjunto" : "conjuntos"}</Chip>
                          <Chip><IconBrowserCheck className="size-3 text-purple-400" /><Conta done={L.ad.done} total={L.ad.total} /> {L.ad.total === 1 ? "anúncio" : "anúncios"}</Chip>
                        </div>
                        {/* na fila a referência não mostra o progresso */}
                        {!naFila && (
                          <div className="mt-4">
                            <div className="mb-1.5 flex items-center justify-between text-xs"><span className="text-[11px] text-muted-foreground">Progresso</span><span className="text-[13px] font-semibold">{seg.pct}%</span></div>
                            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-primary/20" role="progressbar" aria-valuenow={seg.pct} aria-valuemin={0} aria-valuemax={100}>
                              {/* processados/total num só trecho, sem vermelho (como na referência): verde terminado, degradê azul processando */}
                              <div className={cn("h-full transition-all", fin ? "bg-gradient-to-r from-[#4ade80] to-[#4ade80]/80" : j.status === "running" ? "bg-gradient-to-r from-blue-500 to-blue-400" : "bg-primary")} style={{ width: `${seg.pct}%` }} />
                            </div>
                          </div>
                        )}
                      </>
                    )}
                    {L.campaign.done > 0 && (
                      <Link href={`/campanhas?contas=${j.accountIds.join(",")}`} className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-[8px] bg-primary px-3 py-2 text-sm font-medium text-primary-foreground outline-none transition-[color,box-shadow] hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-auto">
                        <IconExternalLink className="size-4" />Ver campanhas criadas
                      </Link>
                    )}
                    {isOpen && (itensDe[j.id] ? <Arvore items={itensDe[j.id]} /> : <p className="mt-4 border-t border-dashed border-border pt-4 text-xs text-muted-foreground">Carregando detalhes...</p>)}
                  </article>
                );
              })}
              {totalPag > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                  <p className="text-xs text-muted-foreground">Página {pagina} de {totalPag}</p>
                  <div className="flex flex-wrap items-center justify-center gap-1">
                    <Button variant="outline" size="sm" aria-label="Página anterior" disabled={pagina === 1} onClick={() => irPara(pagina - 1)} className="h-10 px-2.5 sm:h-8"><ChevronLeft className="size-4" /></Button>
                    <div className="flex items-center gap-1">
                      {paginas(pagina, totalPag).map((p, i) => (p === 0 ? <span key={`r${i}`} className="px-2 text-muted-foreground">...</span> : (
                        <Button key={p} variant={p === pagina ? "default" : "outline"} size="sm" aria-current={p === pagina ? "page" : undefined} onClick={() => irPara(p)} className={cn("size-10 p-0 text-sm sm:size-8", p === pagina && "pointer-events-none")}>{p}</Button>
                      )))}
                    </div>
                    <Button variant="outline" size="sm" aria-label="Próxima página" disabled={pagina === totalPag} onClick={() => irPara(pagina + 1)} className="h-10 px-2.5 sm:h-8"><ChevronRight className="size-4" /></Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
  );
  // como na referência, o bloco do Dashboard some quando não há lote (com o filtro Classe de erro fica o vazio com "Limpar filtros")
  if (embutida && !semClasse.length) return null;

  return (
    <div>
      {embutida ? lista : (
      <>
      {/* contadores num quadro com contorno e divisórias, 24px acima das abas, como na referência */}
      <div className="mb-6 grid grid-cols-2 overflow-hidden rounded-[14px] border border-border bg-card/50 backdrop-blur-sm sm:grid-cols-4">
        {STATS.map((s, i) => (
          <div key={s.key} className={cn("flex items-center gap-2 border-border/50 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3.5", i === 0 || i === 2 ? "border-r" : i === 1 && "sm:border-r", i < 2 && "border-b sm:border-b-0")}>
            <s.icon className={`size-4 shrink-0 ${s.box}`} />
            <div className="min-w-0">
              <div className={`text-lg font-bold leading-none ${s.num}`}>{kpis[s.key]}</div>
              <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* abas da referência: setas ←/→ trocam de aba; inativa não muda com o mouse. Como lá, cada aba monta a própria lista:
          os cartões abertos fecham e "N new" zera */}
      <Tabs.Root value={tab} onValueChange={(v) => { setTab(v as TabId); setAbertos(new Set()); setNovos({ vistos: new Set(), n: 0, calar: v === "todos" }); }}>
        <Tabs.List activateOnFocus className="inline-flex flex-wrap gap-1 rounded-[10px] bg-muted/50 p-1">
          {TABS.map((t) => (
            <Tabs.Tab
              key={t.id} value={t.id}
              className={cn("flex h-[26px] cursor-pointer items-center rounded-[8px] border px-2 py-1 text-xs font-medium transition-[color,box-shadow] focus-visible:border-ring focus-visible:outline-1 focus-visible:outline-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", tab === t.id ? "border-input bg-input/30 text-foreground shadow-sm focus-visible:border-input" : "border-transparent text-muted-foreground")}
            >
              {t.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>

      {/* a lista fica no painel da aba (focável, como o TabsContent da referência) */}
      <Tabs.Panel value={tab} className="outline-none">{lista}</Tabs.Panel>
      </Tabs.Root>
      </>
      )}

      {/* painel lateral "Detalhes da fila" (720px, entra deslizando da direita em 300 ms) */}
      <Dialog.Root open={painel.aberto} onOpenChange={(o) => { if (!o) setPainel((p) => ({ ...p, aberto: false })); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup finalFocus={false} className="fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-full flex-col overflow-x-hidden border-l bg-background shadow-lg outline-none transition-transform duration-300 ease-in-out data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full sm:max-w-[720px]">
            <Dialog.Title className="sr-only">Detalhes da fila</Dialog.Title>
            <Dialog.Description className="sr-only">Dossiê completo da fila: resumo, configuração, itens e erros.</Dialog.Description>
            {jobPainel && (
              <Painel
                job={jobPainel} itens={itensDe[jobPainel.id]} aba={painel.aba} filtro={painel.filtro}
                onAba={(aba) => setPainel((p) => ({ ...p, aba }))} onFiltro={(filtro) => setPainel((p) => ({ ...p, filtro }))}
                exportando={rodando.has(`exportar:${jobPainel.id}`)} onExportar={() => void exportarFila(jobPainel)}
                onReutilizar={canWrite && jobPainel.mine && !jobPainel.deleted ? () => { setPainel((p) => ({ ...p, aberto: false })); pedir("reutilizar", jobPainel.id); } : undefined}
              />
            )}
            <Dialog.Close className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"><X className="size-4" /><span className="sr-only">Fechar</span></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <ExportarFilas jobs={jobs} open={exportOpen} onOpenChange={setExportOpen} />
      <NotaInterna job={jobs.find((j) => j.id === nota.id)} open={nota.aberto} onOpenChange={(o) => setNota((n) => ({ ...n, aberto: o }))} />

      <AlertDialog.Root open={conf.aberto} onOpenChange={(o) => { if (!o) setConf((s) => ({ ...s, aberto: false })); }}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 max-h-[90vh] gap-4 overflow-y-auto overflow-x-hidden rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 [&>*]:min-w-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex flex-col gap-2 text-center sm:text-left">
              <AlertDialog.Title className="text-lg leading-none font-semibold">{c.titulo}</AlertDialog.Title>
              <AlertDialog.Description className="text-sm text-muted-foreground">{c.texto}</AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close render={<Button variant="outline" />}>{c.nao}</AlertDialog.Close>
              <AlertDialog.Close render={<Button className={cn(conf.tipo === "cancelar" && "bg-destructive hover:bg-destructive/90")} />} onClick={confirmar}>{c.sim}</AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}

const FILTRO_EXPORT: FiltroExport = { de: "", ate: "", data: "criacao", perfil: "", conta: "", nome: "", id: "", status: [], resultado: "todos", lixeira: false };
const campo = "h-9 w-full min-w-0 rounded-[8px] border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";
const rotuloCampo = "flex items-center gap-1.5 text-sm font-medium leading-none";
const SEP = { semi: ";", virgula: ",", tab: "\t" } as const;

// janela "Exportar filas" da referência; os filtros valem para os lotes desta tela (até 200, os mesmos da lista)
function ExportarFilas({ jobs, open, onOpenChange }: { jobs: FilaJob[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [f, setF] = useState(FILTRO_EXPORT);
  const [modo, setModo] = useState<"A" | "B">("A");
  const [sep, setSep] = useState<keyof typeof SEP>("semi");
  const [gerando, setGerando] = useState(false);
  const muda = (p: Partial<FiltroExport>) => setF((x) => ({ ...x, ...p }));
  const gerar = async () => {
    setGerando(true);
    try {
      const lotes = filtrarExport(jobs, f);
      let rows: (string | number)[][] = resumoRows(lotes);
      if (modo === "A") {
        const ids = lotes.filter((j) => j.status !== "draft").map((j) => j.id);
        const r = ids.length ? await itensParaExportar(ids) : { ok: true as const, items: [] };
        if (!r.ok) throw new Error(r.error);
        rows = exportRows(r.items);
      }
      baixar(toCsv(rows, SEP[sep]), `filas-${new Date().toISOString().slice(0, 10)}.csv`);
      toast.success("CSV gerado");
      onOpenChange(false);
    } catch {
      toast.error("Falha ao gerar o CSV");
    } finally {
      setGerando(false);
    }
  };
  const texto = (l: string, k: "perfil" | "conta" | "nome" | "id", ph: string, mono?: boolean) => (
    <label className="grid gap-1.5"><span className={rotuloCampo}>{l}</span><input value={f[k]} onChange={(e) => muda({ [k]: e.target.value })} placeholder={ph} className={cn(campo, mono && "font-mono")} /></label>
  );
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 grid max-h-[90vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-xl border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:max-w-[560px] sm:gap-4 sm:p-6">
          <div className="flex flex-col gap-2 text-center sm:text-left">
            <Dialog.Title className="flex items-center gap-2 text-lg font-semibold leading-none"><IconDownload className="size-4" />Exportar filas</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">Gera um CSV completo das filas com filtros aplicados no servidor. Modo detalhado inclui 1 linha por item (campanha, conjunto, anúncio) com horário de subida e mídia.</Dialog.Description>
          </div>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { muda({ resultado: "com_falhas" }); setModo("A"); }}>Falhas no período</Button>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setF(FILTRO_EXPORT); setModo("A"); }}>Tudo (detalhado)</Button>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setF({ ...FILTRO_EXPORT, status: ["PAUSED_RATE_LIMIT"] }); setModo("B"); }}>Filas em cooldown</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5"><span className={rotuloCampo}>Modo</span>
                <Select value={modo} onChange={(e) => setModo(e.target.value as "A" | "B")} className={campo}><option value="A">Detalhado por item (A)</option><option value="B">Resumo por fila (B)</option></Select>
              </label>
              <label className="grid gap-1.5"><span className={rotuloCampo}>Delimitador</span>
                <Select value={sep} onChange={(e) => setSep(e.target.value as keyof typeof SEP)} className={campo}><option value="semi">Ponto e vírgula (Excel BR)</option><option value="virgula">Vírgula</option><option value="tab">Tabulação</option></Select>
              </label>
            </div>
            <div className="grid gap-1.5">
              <span className={rotuloCampo}>Período</span>
              <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <input type="date" aria-label="De" title="De" value={f.de} onChange={(e) => muda({ de: e.target.value })} className={campo} />
                <input type="date" aria-label="Até" title="Até" value={f.ate} onChange={(e) => muda({ ate: e.target.value })} className={campo} />
                <Select aria-label="Data do período" value={f.data} onChange={(e) => muda({ data: e.target.value as FiltroExport["data"] })} className={cn(campo, "w-[130px]")}><option value="criacao">Criação</option><option value="inicio">Início</option><option value="conclusao">Conclusão</option></Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {texto("Perfil Facebook", "perfil", "Nome do perfil")}
              {texto("Conta de anúncio", "conta", "Nome ou ID da conta")}
              {texto("Nomenclatura", "nome", "Busca parcial no nome")}
              {texto("ID da fila", "id", "Exato ou prefixo", true)}
            </div>
            <div className="grid gap-1.5">
              <span className={rotuloCampo}><IconFilter className="size-3" />Status</span>
              <div className="flex flex-wrap gap-1">
                {STATUS_EXPORT.map((s) => {
                  const on = f.status.includes(s);
                  return <Button key={s} type="button" size="sm" variant={on ? "secondary" : "outline"} aria-pressed={on} className="h-6 px-2 text-[11px]" onClick={() => muda({ status: on ? f.status.filter((x) => x !== s) : [...f.status, s] })}>{s}</Button>;
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">Nenhum selecionado = todos os status.</p>
            </div>
            <label className="grid gap-1.5"><span className={rotuloCampo}>Resultado</span>
              <Select value={f.resultado} onChange={(e) => muda({ resultado: e.target.value as FiltroExport["resultado"] })} className={campo}>
                <option value="todos">Todos</option><option value="com_falhas">Com falhas</option><option value="sem_falhas">Sem falhas</option><option value="sucesso_total">Sucesso total</option><option value="falha_total">Falha total</option>
              </Select>
            </label>
            <button type="button" role="checkbox" aria-checked={f.lixeira} onClick={() => muda({ lixeira: !f.lixeira })} className="flex w-fit cursor-pointer items-center gap-2 text-sm">
              <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[6px] border shadow-xs", f.lixeira ? "border-primary bg-primary text-primary-foreground" : "border-input dark:bg-input/30")}>{f.lixeira && <Check className="size-3.5" />}</span>Incluir lixeira
            </button>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close render={<Button type="button" variant="ghost" />}>Cancelar</Dialog.Close>
            <Button type="button" disabled={gerando} onClick={() => void gerar()}>
              {gerando ? <><IconLoader2 className="size-4 animate-spin" />Gerando...</> : <><IconDownload className="size-4" />Gerar CSV</>}
            </Button>
          </div>
          <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// janela "Editar nota interna" da referência (título sempre "Editar"); apagar o texto remove a nota
function NotaInterna({ job, open, onOpenChange }: { job: FilaJob | undefined; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);
  // ao abrir, o campo recebe a nota atual
  const [aberta, setAberta] = useState(open);
  if (aberta !== open) {
    setAberta(open);
    if (open) setTexto(job?.note ?? "");
  }
  const salvar = async () => {
    if (!job) return;
    setSalvando(true);
    const r = await salvarNota(job.id, texto.trim() || null).catch((): R => ({ ok: false, error: "" }));
    setSalvando(false);
    if (!r.ok) return void toast.error(r.error || "Não foi possível salvar a nota interna");
    toast.success("Nota interna salva");
    onOpenChange(false);
    router.refresh();
  };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!salvando) onOpenChange(o); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 grid max-h-[90vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-xl border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:max-w-[480px] sm:gap-4 sm:p-6">
          <div className="flex flex-col gap-2 text-center sm:text-left">
            <Dialog.Title className="flex items-center gap-2 text-lg font-semibold leading-none"><IconNote className="size-5" />Editar nota interna</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">Um rótulo seu para reconhecer esta fila sem depender do nome técnico.</Dialog.Description>
          </div>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <span className="block text-sm font-medium">Fila</span>
              <p className="break-words font-mono text-xs text-muted-foreground">{job?.name}</p>
            </div>
            <div className="space-y-2">
              <label htmlFor="bulk-internal-note" className="block text-sm font-medium">Nota interna</label>
              <textarea
                id="bulk-internal-note" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Digite aqui" maxLength={280} rows={3} disabled={salvando}
                className="flex field-sizing-content min-h-16 w-full min-w-0 resize-none whitespace-pre-wrap break-words rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none [overflow-wrap:anywhere] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30"
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Aparece no card e na busca da fila.</p>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{texto.length}/280</span>
              </div>
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close disabled={salvando} render={<Button type="button" variant="outline" className="h-9 px-4" />}>Cancelar</Dialog.Close>
            <Button type="button" disabled={salvando} className="h-9 px-4" onClick={() => void salvar()}>
              {salvando && <IconLoader2 className="mr-2 size-4 animate-spin" />}Salvar
            </Button>
          </div>
          <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// nome do lote cortado em N linhas, com "Ver mais"/"Ver menos" só quando passa do limite (como na referência)
function Nome({ texto, linhas, id, className }: { texto: string; linhas: number; id?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [inteiro, setInteiro] = useState(false);
  const [corta, setCorta] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(() => setCorta(el.scrollHeight > el.clientHeight + 1));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return (
    <span className="block min-w-0">
      <span ref={ref} id={id} className={cn("block break-words [overflow-wrap:anywhere]", className)} style={inteiro ? undefined : { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: linhas, overflow: "hidden" }}>{texto}</span>
      {(corta || inteiro) && (
        <button type="button" aria-expanded={inteiro} onClick={() => setInteiro(!inteiro)} className="mt-0.5 block cursor-pointer text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{inteiro ? "Ver menos" : "Ver mais"}</button>
      )}
    </span>
  );
}

// Tipo, Lance e Classe de erro: menu de 224px alinhado à esquerda, marca vários sem fechar; contador no gatilho.
// `quadrado`: caixinha própria antes do texto, ícone antes do rótulo e sem seta (Classe de erro)
function FiltroMenu({ rotulo, aria, icone, quadrado, opcoes, marcados, onChange }: {
  rotulo: string; aria?: string; icone?: React.ReactNode; quadrado?: boolean; opcoes: [string, string][]; marcados: string[]; onChange: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const n = marcados.length;
  const alternarOpcao = (v: string) => onChange((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]));
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={aria} className={cn(gatilho, menuAberto, quadrado ? "gap-1" : "gap-1.5")}>
        {icone}{rotulo}
        {n > 0 && <span className={cn(contador, quadrado && "ml-1")}>{n}</span>}
        {!quadrado && <IconChevronDown className="size-3.5 opacity-50" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="start" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className={cn(caixa, "w-56", quadrado && "max-h-80 overflow-y-auto")}>
            {opcoes.map(([v, l]) => {
              const on = marcados.includes(v);
              return (
                <Menu.CheckboxItem key={v} checked={on} onCheckedChange={() => alternarOpcao(v)} className={cn(opcao, quadrado ? "px-2" : "relative pr-2 pl-8")}>
                  {quadrado ? (
                    <span className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>{on && <Check className="size-2.5" />}</span>
                  ) : (
                    <Menu.CheckboxItemIndicator className="pointer-events-none absolute left-2 flex size-3.5 items-center justify-center"><Check className="size-4 shrink-0" /></Menu.CheckboxItemIndicator>
                  )}
                  <span className="flex-1">{l}</span>
                </Menu.CheckboxItem>
              );
            })}
            {quadrado && n > 0 && <Menu.Item closeOnClick={false} onClick={() => onChange([])} className={cn(opcao, "mt-1 border-t px-2 text-muted-foreground")}>Limpar tudo</Menu.Item>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

// "Todos os perfis": caixa de 320px alinhada pela direita, com busca e marcação de vários (como na referência)
function FiltroPerfis({ perfis, marcados, onChange }: { perfis: { id: string; name: string }[]; marcados: string[]; onChange: React.Dispatch<React.SetStateAction<string[]>> }) {
  const [busca, setBusca] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const t = norm(busca.trim());
  const lista = [...perfis].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).filter((p) => norm(p.name).includes(t));
  const n = marcados.length;
  return (
    <Popover.Root onOpenChange={(o) => { if (!o) setBusca(""); }}>
      <Popover.Trigger role="combobox" aria-label="Filtrar filas por perfil do Facebook" className={cn(gatilho, "gap-1.5 font-normal")}>
        <IconUsers className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="whitespace-nowrap text-left">{n ? `${n} ${n === 1 ? "perfil" : "perfis"}` : "Todos os perfis"}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={campo} className={cn(caixa, "w-[min(20rem,calc(100vw-2rem))] p-0")}>
            <div className="flex h-9 items-center gap-2 border-b px-3">
              <Search className="size-4 shrink-0 opacity-50" />
              <input ref={campo} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar perfil" aria-label="Buscar perfil" className="flex h-10 w-full rounded-[8px] bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div className="max-h-72 overflow-y-auto py-1">
              {!lista.length ? <div className="py-6 text-center text-sm text-muted-foreground">Nenhum perfil encontrado</div> : lista.map((p) => {
                const on = marcados.includes(p.id);
                return (
                  <button key={p.id} type="button" role="checkbox" aria-checked={on} onClick={() => onChange((m) => (m.includes(p.id) ? m.filter((x) => x !== p.id) : [...m, p.id]))} className="flex w-full cursor-pointer select-none items-center gap-2 px-3 py-2 text-left outline-none hover:bg-accent/50 focus-visible:bg-accent/50">
                    <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[6px] border shadow-xs", on ? "border-primary bg-primary text-primary-foreground" : "border-input dark:bg-input/30")}>{on && <Check className="size-3.5" />}</span>
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px]">{p.name.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase() || "?"}</span>
                    <span className="min-w-0 flex-1 break-words text-sm">{p.name}</span>
                  </button>
                );
              })}
            </div>
            {n > 0 && <div className="flex items-center justify-end border-t px-3 py-2"><Button variant="ghost" size="sm" onClick={() => onChange([])} className="h-6 border-0 px-2 text-[11px] text-muted-foreground hover:text-foreground">Limpar</Button></div>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// conteúdo do painel "Detalhes da fila": topo com progresso e selos, abas Resumo/Configuração/Itens/Erros e rodapé
function Painel({ job, itens, aba, filtro, onAba, onFiltro, exportando, onExportar, onReutilizar }: {
  job: FilaJob; itens: FilaItem[] | undefined; aba: string; filtro: string; onAba: (v: string) => void; onFiltro: (v: string) => void;
  exportando: boolean; onExportar: () => void; onReutilizar?: () => void;
}) {
  const proc = job.done + job.failed;
  const pct = job.total ? Math.min(100, Math.round((proc / job.total) * 100)) : 0;
  const restantes = Math.max(0, job.total - proc);
  const fin = FIN.includes(job.status);
  const [rotulo, tom] = STATUS_PAINEL[job.status] ?? [job.status, "bg-muted text-muted-foreground"];
  const lista = itens ? [...itens].reverse() : []; // mais recentes primeiro, como na referência
  const porId = new Map(lista.map((i) => [i.id, i]));
  const cascata = (i: FilaItem) => i.status === "failed" && (i.errorKind === "cascata" || porId.get(i.parentId ?? "")?.status === "failed");
  const falhos = lista.filter((i) => i.status === "failed");
  const filtrados = filtro === "falhas" ? falhos : filtro === "sucesso" ? lista.filter((i) => i.status === "done") : filtro === "cascata" ? lista.filter(cascata) : lista;
  // started_at é renovado a cada escrita: o menor marca o início e o maior, o fim
  const inicios = lista.map((i) => Date.parse(i.startedAt ?? "")).filter((t) => !Number.isNaN(t));
  const datas = ([["Criada em", Date.parse(job.createdAt)], ["Iniciada em", inicios.length ? Math.min(...inicios) : NaN], ["Concluída em", fin && inicios.length ? Math.max(...inicios) : NaN]] as const).filter(([, t]) => !Number.isNaN(t));
  const contas = [...new Map(lista.map((i) => [i.accountId, i])).values()];
  // anúncios agrupados pela mídia, na ordem de criação: base de "Por mídia" e do bloco "Criativos"
  const grupos = new Map<string, { m: NonNullable<FilaItem["media"]>; ads: FilaItem[] }>();
  for (const i of itens ?? []) if (i.level === "ad" && i.media) { const g = grupos.get(i.media.id) ?? { m: i.media, ads: [] }; g.ads.push(i); grupos.set(i.media.id, g); }
  const midias = [...grupos.values()];
  // App usado vira selo depois do tipo de compra, como na referência
  const app = job.connectionKind === "app";
  const selos = [app ? null : job.connectionName, job.budgetMode, app ? job.connectionName : null, job.accountIds.length > 1 ? `${job.accountIds.length} contas` : null].filter((s): s is string => !!s);
  const niveis = [["campaign", "Campanhas", IconFolders], ["adset", "Conjuntos", IconLayoutGrid], ["ad", "Anúncios", IconPhoto]] as const;
  const cfg = job.cfg;
  const blocos: [string, [string, string | number | null][]][] = cfg ? [
    ["Compra", [["Tipo de compra", job.budgetMode ?? null], ["Objetivo", cfg.objective], ["Orçamento", cfg.budget]]],
    ["Estrutura", [["Campanhas", cfg.campaigns], ["Conjuntos por campanha", cfg.adsetsPerCampaign], ["Anúncios por conjunto", cfg.adsPerAdset], ["Nível de criativo", cfg.creativeLevel], ["Campanhas por criativo", cfg.campaignsPerCreative], ["Criativos selecionados", cfg.creatives]]],
    ["Infraestrutura", [["Perfil", job.connectionName], ["App Facebook", job.connectionKind === "app" ? job.connectionName : null]]],
  ] : [];
  const baixarErros = () => {
    baixarCsv(falhos.map((i) => ({ job: job.name, level: i.level, name: i.name, account: i.account, status: i.status, error: i.error, errorKind: i.errorKind })), `fila-${job.id.slice(0, 8)}-itens-com-falha.csv`);
    toast.success("CSV dos itens com falha gerado");
  };
  const esqueleto = <div className="space-y-3">{["h-5 w-2/5", "h-20 w-full", "h-5 w-1/3", "h-28 w-full"].map((s) => <div key={s} className={cn("animate-pulse rounded-md bg-accent", s)} />)}</div>;

  return (
    <>
      <div className="shrink-0 space-y-3 border-b bg-background px-5 pb-4 pt-5">
        <div className="flex items-start justify-between gap-3 pr-8">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold leading-snug"><Nome texto={job.name} linhas={3} className="text-base font-semibold leading-snug" /></h2>
            <button type="button" title="Copiar ID da fila" onClick={() => void copyText(job.id, "ID da fila copiado")} className="flex cursor-pointer items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">
              <span className="break-all text-left">{job.id}</span><IconCopy className="size-3 shrink-0" />
            </button>
          </div>
          <span className={cn("inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-transparent px-2 py-0.5 text-xs font-medium", tom)}>{rotulo}</span>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{proc} de {job.total} itens processados</span>
            <span className="flex items-center gap-3">
              <span className="text-[#4ade80]">{job.done} sucesso</span>
              {job.failed > 0 && <span className="text-destructive">{falhasTxt(job.failed)}</span>}
              {restantes > 0 && <span>{restantes} restantes</span>}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-primary/20" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
        </div>
        {(selos.length > 0 || job.deleted || job.isWarmupTest) && (
          <div className="flex flex-wrap gap-1.5">
            {job.isWarmupTest && <span className={cn(selo, "border-amber-500/30 bg-amber-500/10 text-amber-500")}>Teste/Aquecimento</span>}
            {selos.map((s) => <span key={s} className={selo}>{s}</span>)}
            {job.deleted && <span className={cn(selo, "text-destructive")}>Na lixeira</span>}
          </div>
        )}
      </div>

      <Tabs.Root value={aba} onValueChange={(v) => onAba(String(v))} className="flex min-h-0 flex-1 flex-col gap-2">
        <Tabs.List activateOnFocus className="mx-5 mt-3 grid h-9 w-auto shrink-0 grid-cols-4 items-center rounded-[10px] bg-muted p-[3px] text-muted-foreground">
          {ABAS.map(([v, l]) => (
            <Tabs.Tab
              key={v} value={v} disabled={v === "erros" && !falhos.length}
              className={cn("inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] border border-transparent px-2 py-1 text-sm font-medium outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-[disabled]:pointer-events-none data-[disabled]:opacity-50", aba === v ? "border-input bg-input/30 text-foreground shadow-sm" : "text-muted-foreground")}
            >
              {l}{v === "erros" && falhos.length > 0 && <span className="ml-1.5 rounded-full bg-destructive/10 px-1.5 text-[10px] text-destructive">{falhos.length}</span>}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-3">
          <Tabs.Panel value="resumo" className="space-y-5 outline-none">
            {/* como na referência, Resumo e Configuração esperam o dossiê (itens) com o esqueleto */}
            {!itens ? esqueleto : <>
            {job.failed > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm">
                <IconAlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-medium text-destructive">{falhasTxt(job.failed)} nesta fila</p>
                  <p className="text-xs text-muted-foreground">Alguns itens não foram criados. Os contadores abaixo podem não destacar onde ocorreram as falhas.</p>
                </div>
                {falhos.length > 0 && <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 border-destructive/40 px-2.5 text-xs text-destructive hover:text-destructive" onClick={() => onAba("erros")}>Ver erros</Button>}
              </div>
            )}
            <section>
              <h3 className="mb-2 text-sm font-medium">Linha do tempo</h3>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-md border p-3 text-sm sm:grid-cols-2">
                {datas.map(([l, t]) => <div key={l} className="flex items-center justify-between gap-2"><dt className="text-muted-foreground">{l}</dt><dd className="font-mono text-xs">{dataHora(t)}</dd></div>)}
              </dl>
            </section>
            {job.levels.campaign.total + job.levels.adset.total + job.levels.ad.total > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Planejado vs subido</h3>
                <div className="grid grid-cols-3 gap-2">
                  {niveis.map(([k, l, Icone]) => {
                    const { done, total } = job.levels[k];
                    const f = falhos.filter((i) => i.level === k).length;
                    return (
                      <div key={k} className={cn("rounded-md border p-3 text-center", f > 0 && "border-destructive/30 bg-destructive/5")}>
                        <Icone className={cn("mx-auto mb-1 size-4", f > 0 ? "text-destructive" : "text-muted-foreground")} />
                        <p className="text-sm font-semibold"><span className={cn(f > 0 && "text-destructive")}>{f > 0 ? Math.max(0, Math.min(done, total - f)) : done}</span><span className="text-xs font-normal text-muted-foreground"> / {total}</span></p>
                        <p className="text-xs text-muted-foreground">{l}</p>
                        {f > 0 && <p className="mt-0.5 text-[11px] font-medium text-destructive">{falhasTxt(f)}</p>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            {midias.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Por mídia</h3>
                <div className="overflow-hidden rounded-md border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                        <th className="px-3 py-2 font-medium">Mídia</th><th className="px-3 py-2 text-right font-medium">Anúncios criados</th>
                        <th className="px-3 py-2 text-right font-medium">Campanhas</th><th className="px-3 py-2 text-right font-medium">Conjuntos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {midias.map(({ m, ads }) => {
                        const n = (...s: string[]) => ads.filter((a) => s.includes(a.status)).length;
                        const conjuntos = new Set(ads.map((a) => a.parentId));
                        const campanhas = new Set([...conjuntos].flatMap((c) => porId.get(c ?? "")?.parentId ?? []));
                        // textos da referência: "falha" sempre no singular; cancelado conta como pulado
                        const extra = ([["falha", n("failed"), "text-destructive"], ["pendente", n("pending", "running"), undefined], ["pulados", n("canceled"), undefined]] as const).filter(([, q]) => q > 0);
                        return (
                          <tr key={m.id} className="border-b last:border-b-0">
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2"><IconeMidia kind={m.kind} /><span className="break-words">{m.name}</span></div>
                              {extra.length > 0 && <p className="mt-0.5 pl-6 text-[11px] text-muted-foreground">{extra.map(([l, q, cl], k) => <span key={l}>{k > 0 && " · "}<span className={cl}>{q} {l}</span></span>)}</p>}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-xs">{n("done")}<span className="text-muted-foreground"> / {ads.length}</span></td>
                            <td className="px-3 py-2 text-right font-mono text-xs">{campanhas.size}</td>
                            <td className="px-3 py-2 text-right font-mono text-xs">{conjuntos.size}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {contas.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Contas envolvidas</h3>
                <ul className="space-y-1 rounded-md border p-3 text-sm">
                  {contas.map((i) => <li key={i.accountId} className="flex items-center justify-between gap-2"><span className="break-words">{i.account}</span><span className="shrink-0 font-mono text-xs text-muted-foreground">{i.act ?? ""}</span></li>)}
                </ul>
              </section>
            )}
            </>}
          </Tabs.Panel>

          <Tabs.Panel value="config" className="space-y-5 outline-none">
            {!itens ? esqueleto : !cfg ? <p className={vazioBox}>Configuração indisponível para esta fila.</p> : blocos.map(([titulo, linhas]) => (
              <section key={titulo}>
                <h3 className="mb-2 text-sm font-medium">{titulo}</h3>
                <dl className="space-y-1.5 rounded-md border p-3 text-sm">
                  {linhas.map(([l, v]) => <div key={l} className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{l}</dt><dd className="break-words text-right">{v ?? "-"}</dd></div>)}
                </dl>
              </section>
            ))}
            {cfg && midias.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Criativos</h3>
                <ul className="space-y-1 rounded-md border p-3 text-sm">
                  {midias.map(({ m }) => <li key={m.id} className="flex items-center gap-2"><IconeMidia kind={m.kind} /><span className="break-words">{m.name}</span></li>)}
                </ul>
              </section>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="itens" className="space-y-3 outline-none">
            {!itens ? esqueleto : !lista.length ? <p className={vazioBox}>Ainda não há itens para esta fila.</p> : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {FILTROS_ITENS.map(([v, l]) => <Button key={v} type="button" size="sm" variant={filtro === v ? "default" : "ghost"} className={cn("h-7 border-0 px-2.5 text-xs", filtro === v && "bg-destructive text-white hover:bg-destructive/80")} onClick={() => onFiltro(v)}>{l}</Button>)}
                  <span className="ml-auto self-center text-xs text-muted-foreground">{filtrados.length} itens</span>
                </div>
                {!filtrados.length ? <p className={vazioBox}>Nenhum item para este filtro.</p> : (
                  <ul className="space-y-1.5">
                    {filtrados.map((i) => (
                      <li key={i.id} className="rounded-md border px-3 py-2 text-sm">
                        <div className="flex items-start gap-2">
                          <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", PONTO[i.status] ?? "bg-muted-foreground")} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className={nivelTag}>{i.level}</span>
                              <span className="break-words font-medium">{i.name}</span>
                              {cascata(i) && <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">cascata</span>}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                              <span>{i.account}</span>
                              {i.page && <span>{i.page.name}</span>}
                              {i.media && <span className="flex items-center gap-1"><IconPhoto className="size-3" />{i.media.name}</span>}
                              {i.startedAt && i.status === "done" && <span className="flex items-center gap-1"><IconClock className="size-3" />subido às {dataHora(i.startedAt)}</span>}
                            </div>
                          </div>
                          {i.fbId && (
                            <button type="button" title="Copiar ID do Facebook" onClick={() => void copyText(i.fbId!, "ID do Facebook copiado")} className="flex shrink-0 cursor-pointer items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">{i.fbId}<IconCopy className="size-3" /></button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="erros" className="space-y-3 outline-none">
            {!falhos.length ? <p className={vazioBox}>Nenhum erro nesta fila.</p> : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{falhasTxt(falhos.length)}</span>
                  <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={baixarErros}><IconDownload className="mr-1.5 size-3.5" />Baixar CSV dos itens com falha</Button>
                </div>
                {falhos.map((i) => {
                  // como na referência: linha amigável (quando conhecida) e depois a mensagem crua; sem o "Como corrigir", cujos passos não foram copiados
                  const principal = erroAmigavel(i.code, i.subcode) ?? i.error ?? "Erro desconhecido";
                  const bruta = i.raw ?? i.error;
                  return (
                  <div key={i.id} className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
                    <div className="flex items-start gap-2">
                      <X className="mt-0.5 size-4 shrink-0 text-destructive" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><span className={nivelTag}>{i.level}</span><span className="break-words font-medium">{principal}</span></div>
                        <p className="break-words text-xs text-muted-foreground">{i.name}</p>
                        {bruta && bruta !== principal && <p className="break-words text-xs">{bruta}</p>}
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                          {i.code != null && <span>Código FB {i.code}</span>}
                          {i.subcode != null && <span>Subcódigo {i.subcode}</span>}
                          {i.errorKind && ORIGEM[i.errorKind] && <span>Origem: {ORIGEM[i.errorKind]}</span>}
                          {cascata(i) && <span>Causado por falha do item pai</span>}
                          {i.startedAt && <span className="flex items-center gap-0.5"><IconClock className="size-3" />{dataHora(i.startedAt)}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </>
            )}
          </Tabs.Panel>
        </div>
      </Tabs.Root>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t bg-background px-5 py-3">
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-sm" disabled={exportando} onClick={onExportar}>
          {exportando ? <IconLoader2 className="mr-1.5 size-4 animate-spin" /> : <IconDownload className="mr-1.5 size-4" />}Exportar esta fila
        </Button>
        {onReutilizar && <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 border-0 px-2.5 text-sm" onClick={onReutilizar}><IconRefresh className="mr-1.5 size-4" />Reusar configuração</Button>}
      </div>
    </>
  );
}
