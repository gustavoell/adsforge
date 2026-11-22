# Bloco 4 - Criador de campanha (wizard)

Status: concluído. vitest 273 testes verdes (32 arquivos, +5 em tests/wizard.test.ts), tsc limpo, build ok.

## O que mudou
- `src/lib/bulk/wizard.ts` (novo, puro, testado): passos/progresso, lances por objetivo (Reconhecimento só "Mais resultados"; Cadastros sem ROAS), `stepIssue` (motivo pt-BR para desabilitar Próximo), `structureSummary`, rótulo "Criar N campanhas", `savedAgo`, `paginate`.
- `stepper.tsx`: 4 passos com ícones, linha, ativo/feito, voltar clicável, pílula de %.
- `wizard.tsx`: transição fade/slide 200 ms, rodapé fixo (Salvar rascunho + "salvo há X", Voltar, Próximo / Criar N campanhas com motivo inline), resumo calculado sozinho no passo 4, redirect para `/fila?job=<id>` (a Fila já abria o lote por `job`).
- Passos: Criativos (grade/lista, busca, tipo, paginação 20, selecionados, badges de ordem, vazio com Enviar/Drive/biblioteca via Uploader), Campanha (cartões de objetivo e CBO/ABO, contas com busca e bloqueio com motivo, moeda, lance segmentado, nome com Gerar + exemplo via renderName, mini-resumo, pausadas/ativas), Conjuntos (Estrutura, Conversão com Recarregar por conta, Público salvo ou inline, Posicionamentos, Agendamento), Anúncios (página/IG e URL por conta, listas com adicionar/remover, CTA, link de exibição, prévia de feed), `steps/resumo.tsx`.
- `actions.ts`: nova `recarregarPixels(accountId)` (getWriter + accountToken/canAct, grava via savePixels). Contratos existentes intactos; lock de publicação, accountBlock, confirmActivate e PAUSED padrão preservados.

## Ressalvas
- Não testado visualmente no navegador (só tsc/vitest/build).
- `ui.tsx` Search tem erro de lint react-hooks/set-state-in-effect já existente (código não alterado).
- Textos de rótulo CTA são só exibição; valores enviados continuam os enums da Meta.
- "Gerar" aplica o próximo preset de nomes (ou o padrão), não renderiza um nome literal, para não perder variáveis como {n}.
