// pt-BR labels for codes coming from the database; never show the raw code.
export const TARGET_TYPES: Record<string, string> = {
  bulk_job: "Lote", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio", connection: "Perfil",
  ad_account: "Conta", catalog: "Catálogo", media: "Mídia", media_folder: "Pasta de mídia", preset: "Preset", member: "Membro", pixel: "Pixel", relatorio: "Relatório", landing_protection: "Proteção",
};
export const ACTIONS: Record<string, string> = {
  "bulk.concluir": "Lote concluído", "lote.publicar": "Lote publicado", "lote.rascunho": "Rascunho salvo",
  "lote.retentar": "Tentou de novo os que falharam", "lote.cancelar": "Lote cancelado", "lote.voltar_rascunho": "Lote voltou a rascunho",
  "campanha.status": "Status alterado", "catalogo.criar": "Catálogo criado", "campanha.orcamento": "Orçamento alterado", "campanha.duplicar": "Campanha duplicada", "campanha.excluir": "Item excluído",
  "conexao.adicionar": "Perfil adicionado", "conexao.remover": "Perfil removido", "conexao.sincronizar": "Perfil sincronizado",
  "conta.editar": "Conta editada", "conta.limpeza": "Limpeza de campanhas", "conta.nome": "Nome alterado", "equipe.convidar": "Membro convidado", "equipe.liberar_contas": "Contas liberadas", "equipe.mudar_papel": "Papel alterado", "equipe.remover": "Membro removido",
  "conexao.renomear": "Perfil renomeado", "meta.exclusao_dados": "Pedido de exclusão de dados", "conta.importar_apelidos": "Apelidos importados", "conta.pixels": "Pixels lidos", "conta.sincronizar_criador": "Contas sincronizadas", "lote.reutilizar": "Lote reutilizado", "midia.excluir.storage": "Arquivo removido do armazenamento", "midia.pasta.criar": "Pasta criada", "midia.pasta.excluir": "Pasta excluída", "midia.pasta.mover": "Pasta movida", "midia.pasta.renomear": "Pasta renomeada", "midia.enviar": "Mídia enviada", "midia.excluir": "Mídia excluída", "midia.importar": "Mídia importada", "midia.mover": "Mídia movida", "midia.renomear": "Mídia renomeada", "midia.capa.definir": "Capa do vídeo definida", "midia.capa.remover": "Capa do vídeo removida", "pixel.compartilhar": "Pixel compartilhado",
  "preset.criar": "Preset criado", "preset.editar": "Preset editado", "preset.excluir": "Preset excluído",
  "lote.lixeira": "Lote movido para a lixeira", "lote.restaurar": "Lote restaurado", "publico.criar": "Público criado", "publico.editar": "Público editado", "publico.excluir": "Público excluído", "publico.duplicar": "Público duplicado",
  "relatorio.gerar": "Relatório gerado", "relatorio.excluir": "Relatório excluído", "conta.preferencias": "Preferências salvas", "conta.liberar_permissao": "Permissão liberada",
  "protecao.criar": "Proteção criada", "protecao.atualizar": "Proteção atualizada", "protecao.alternar": "Status da proteção alterado", "protecao.excluir": "Proteção excluída", "protecao.limpar_alertas": "Alertas de proteção limpos",
};
export const targetTypeLabel = (t: string | null) => (t ? TARGET_TYPES[t] ?? "Outro" : "—");
// History's Detail column: the JSON saved by logActivity becomes "Itens: 3 · Contas: 1"; a key without a label shows as is
const DETAIL_KEYS: Record<string, string> = {
  total: "Itens", done: "Sucesso", failed: "Falhas", contas: "Contas", ativar: "Ativar", status: "Status", error: "Erro", erro: "Erro", erros: "Erros", falha: "Falha",
  detail: "Detalhe", name: "Nome", nome: "Nome", kind: "Tipo", tipo: "Tipo", email: "E-mail", papel: "Papel", origem: "Origem", destino: "Destino", host: "Site",
  perfis: "Perfis", conexoes: "Perfis", conexao: "Perfil", feitas: "Feitas", puladas: "Puladas", parou: "Parou", ok: "Ok", atualizadas: "Atualizadas", nao_encontradas: "Não encontradas",
  acao: "Ação", codigo: "Código", bm: "BM", paths: "Arquivos", ids: "Itens", itens: "Itens", accountId: "Conta", dominios: "Domínios", ativo: "Ativo", capa: "Capa",
};
const DETAIL_VALUES: Record<string, Record<string, string>> = {
  status: { done: "Concluído", failed: "Com falha", canceled: "Cancelado", partial: "Parcial" },
  kind: { text: "Texto", targeting: "Público", campaign: "Campanha", naming: "Nomenclatura" },
};
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i; // long id: the first 8 are enough to find it (the full id goes in the Target's title)
export function detailText(d: unknown): string {
  if (d == null || d === "") return "";
  if (typeof d !== "object") return String(d);
  return Object.entries(d).flatMap(([k, v]) => {
    if (v == null || v === "") return [];
    const val = typeof v === "boolean" ? (v ? "Sim" : "Não") : Array.isArray(v) ? String(v.length) : typeof v === "object" ? detailText(v) : DETAIL_VALUES[k]?.[String(v)] ?? (UUID.test(String(v)) ? String(v).slice(0, 8) : String(v));
    return val ? [`${DETAIL_KEYS[k] ?? k}: ${val}`] : [];
  }).join(" · ");
}

// the label says it worked ("Perfil sincronizado"); with result "erro" the phrase changes so it doesn't say the opposite of what happened
const FAILURE_LABELS: Record<string, string> = {
  "conexao.sincronizar": "Falha ao sincronizar o perfil", "conta.sincronizar_criador": "Falha ao sincronizar as contas", "conta.pixels": "Falha ao ler os pixels",
  "lote.publicar": "Falha ao publicar o lote", "bulk.concluir": "Lote concluído com falhas", "midia.enviar": "Falha ao enviar a mídia", "midia.importar": "Falha ao importar a mídia",
  "relatorio.gerar": "Falha ao gerar o relatório", "conta.preferencias": "Falha ao salvar as preferências", "conta.liberar_permissao": "Falha ao liberar a permissão",
};
export const actionLabel = (a: string, result?: string | null) => {
  const ok = ACTIONS[a] ?? (a.startsWith("midia.") ? "Ação de mídia" : "Outra ação");
  return result === "erro" ? FAILURE_LABELS[a] ?? `Falha: ${ok}` : ok;
};
