# Bloco 2 - relatório

Telas refeitas com o kit (PageCard, KpiCard, FilterBar, DataTable, Modal): Contas, Páginas, Fila, Biblioteca de mídia. Sem migração nova.

## Feito
- Contas: abas Contas/Arquivadas, KPIs (total, investido por moeda), filtros, colunas pedidas, aviso de pagamento, ações do dono (apelido/arquivar/origem), Sincronizar (todas as conexões, só dono) e Importar apelidos (CSV `id,apelido`, parser puro `src/lib/csv.ts`, ação `importarApelidos` valida no servidor + logActivity).
- Páginas: filtros (busca, pode anunciar, conexão), foto, Instagram, conexão e tipo de acesso (BM = usuário do sistema, Perfil = perfil/app); botão Sincronizar (dono) reaproveita o sync.
- Fila: KPIs (itens por status), 7 abas, busca por lote/conta, ordenação, Exportar CSV (montado no navegador, `;` + BOM, cabeçalhos pt-BR), Reutilizar configuração (`reutilizarConfig`, cria rascunho e navega), retry/cancelar/voltar a rascunho e polling de 3 s mantidos, detalhe com tabela de itens.
- Mídia: árvore de pastas ("Todas as mídias" = biblioteca inteira), busca, tipo, Grade/Lista, contadores, aviso com limites reais de `media-rules.ts`, seleção com Shift+clique (`src/lib/selection.ts`, também ligado ao DataTable), paginação 25/50/100 no servidor, Google Drive (modal) e Enviar mídia.
- Pendências do bloco 1: nome da conexão preservado ao reconectar; campos secretos `type=password` + `autoComplete="new-password"`; `fb_exchange_token` (addAppConnection) agora POST com segredo no corpo; acesso ao `localStorage` do DataTable dentro de try/catch.

## Não feito / decisões
- Gasto hoje/ontem e teto de gastos omitidos: exigem insights por conta a cada abertura e o spend_cap não é sincronizado hoje.
- Reutilizar configuração copia a config como está; contas fora do alcance de quem copia só são barradas na prévia/publicação.
- Não foi feito teste manual no navegador (sem login/Supabase aqui).

## Revisão do controlador (pendente de correção)
- Important: midia-view.tsx sel stale ao trocar pasta/página/filtro → excluir/mover age em itens invisíveis. Fix: key no MidiaView ou reset de sel/anchor.
- Minor a incluir: csv.ts separador pela 1ª linha não vazia (empate → ';' se começa com \d+;); contas.ts noPayment só se lastSyncAt.
- Minor deferido: importarApelidos sequencial (até 2000 updates); sincronizarTodas sequencial; export CSV truncado em 20000 sem aviso; âncora do Shift não limpa ao ordenar.
