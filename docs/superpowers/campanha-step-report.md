# Passo Campanha: novo layout + campanha existente

Status: concluído. Sem migração de banco (bulk_items já tem status/fb_id).

## UI
- Chrome: "Passo X de 4", barra de ações única no topo direito (preset de campanha só no passo 2, Salvar rascunho, Voltar, Continuar/Criar); rodapé removido. Stepper com check verde e pílula de %.
- Passo Campanha: cartão "Configuração da campanha" + painel "Resumo" sticky (280px), calculado por `liveSummary` (wizard.ts). Objetivo vira dropdown compacto no cabeçalho.
- Seções: Identificação (contas + Sincronizar, toggle de campanha existente), Nome (chips + prévia + N/400), Tipo (CBO/ABO/Catálogo "Em breve"), orçamento, estrutura, lance 2x2, categoria especial, barra Publicar pausadas/ativas.

## Backend
- schema: `specialAdCategories?`, `existingCampaign?` (1 conta, sem nível CAMPAIGN, planShape força 1 campanha).
- expand: item de campanha com `fbId`, payload sem status/orçamento; conjuntos com orçamento só se ABO; nome = nome existente.
- buildItemRows: linha da campanha com status 'done' + fb_id; runPublish insere antes dos filhos.
- publishJob: `verifyExistingCampaign` (Graph GET id: account_id, objetivo, CBO/ABO) com token da conta antes de gravar.
- Ações novas: listExistingCampaigns, sincronizarContas (canAct + log).
- Testes: tests/existing-campaign.test.ts + caso novo em worker.test.ts.
