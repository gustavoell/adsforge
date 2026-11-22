// Rótulos pt-BR para códigos que vêm do banco; nunca mostrar o código cru.
export const TIPOS: Record<string, string> = {
  bulk_job: "Lote", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio", connection: "Perfil",
  ad_account: "Conta", catalog: "Catálogo", media: "Mídia", media_folder: "Pasta de mídia", preset: "Preset", member: "Membro", pixel: "Pixel",
};
export const ACTIONS: Record<string, string> = {
  "bulk.concluir": "Lote concluído", "lote.publicar": "Lote publicado", "lote.rascunho": "Rascunho salvo",
  "lote.retentar": "Tentou de novo os que falharam", "lote.cancelar": "Lote cancelado", "lote.voltar_rascunho": "Lote voltou a rascunho",
  "campanha.status": "Status alterado", "catalogo.criar": "Catálogo criado", "campanha.orcamento": "Orçamento alterado", "campanha.duplicar": "Campanha duplicada", "campanha.excluir": "Item excluído",
  "conexao.adicionar": "Perfil adicionado", "conexao.remover": "Perfil removido", "conexao.sincronizar": "Perfil sincronizado",
  "conta.editar": "Conta editada", "conta.limpeza": "Limpeza de campanhas", "conta.nome": "Nome alterado", "equipe.convidar": "Membro convidado", "equipe.liberar_contas": "Contas liberadas", "equipe.mudar_papel": "Papel alterado", "equipe.remover": "Membro removido",
  "midia.enviar": "Mídia enviada", "midia.excluir": "Mídia excluída", "midia.importar": "Mídia importada", "midia.mover": "Mídia movida", "pixel.compartilhar": "Pixel compartilhado",
  "preset.excluir": "Preset excluído", "publico.criar": "Público criado", "publico.editar": "Público editado", "publico.excluir": "Público excluído",
};
export const tipoLabel = (t: string | null) => (t ? TIPOS[t] ?? "Outro" : "—");
export const actionLabel = (a: string) => ACTIONS[a] ?? (a.startsWith("midia.") ? "Ação de mídia" : "Outra ação");
