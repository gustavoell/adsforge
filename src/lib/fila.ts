// regras puras da Fila (tests/fila.test.ts)
export const TABS = [
  { id: "todos", label: "Todos" }, { id: "rascunhos", label: "Rascunhos" }, { id: "fila", label: "Na fila" },
  { id: "processando", label: "Processando" }, { id: "concluidos", label: "Concluídos" }, { id: "falha", label: "Com falha" }, { id: "cancelados", label: "Cancelados" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

const GROUP: Record<string, TabId> = {
  draft: "rascunhos", queued: "fila", publishing: "fila", running: "processando",
  done: "concluidos", partial: "concluidos", failed: "falha", canceled: "cancelados",
};
export const tabOf = (status: string): TabId | null => GROUP[status] ?? null;
export const inTab = (status: string, tab: TabId) => tab === "todos" || GROUP[status] === tab;

export const LEVEL_LABEL = { campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" } as const;
export const ITEM_LABEL = { pending: "Pendente", running: "Executando", done: "Criado", failed: "Falhou", canceled: "Cancelado" } as const;

export type ExportItem = { job: string; level: string; name: string; account: string; status: string; error: string | null };
export const EXPORT_HEADER = ["Lote", "Nível", "Nome", "Conta", "Status", "Erro"];
export const exportRows = (items: ExportItem[]) => [
  EXPORT_HEADER,
  ...items.map((i) => [
    i.job, LEVEL_LABEL[i.level as keyof typeof LEVEL_LABEL] ?? i.level, i.name, i.account, ITEM_LABEL[i.status as keyof typeof ITEM_LABEL] ?? i.status, i.error ?? "",
  ]),
];
