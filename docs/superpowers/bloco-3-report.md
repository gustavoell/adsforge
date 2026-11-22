# Bloco 3 - Campanhas, Dashboard, Públicos, Métricas

## Feito
- **Campanhas**: filtros (contas multi, período, status, só reprovados, busca), botão Nova campanha, chips de Visões com contagem (Todas/Gastando/Sem entrega/Reprovados), Salvar visão (localStorage, helper puro em `src/lib/campanhas.ts`), abas com contagem (contagens dos outros níveis via `limit=0&summary=total_count`), DataTable com Colunas (15 colunas, ~10 visíveis por padrão), ações antigas mantidas (status, orçamento, duplicar com regra >3 filhos, excluir), motivo de reprovação nos anúncios. `actions.ts` intocado.
- **Dashboard**: "Olá, {nome}" + data por extenso (São Paulo), KPIs (Contas ativas, Produtividade semana/total, Taxa de aprovação, Lotes na fila), gráfico com 7/30/90 dias, alertas com estado "Tudo certo!", atividade recente com "Ver tudo".
- **Públicos** (`/publicos`): presets `targeting`; KPIs, DataTable, Modal Novo/Editar (locais via searchGeo, interesses via searchInterests, idade, gênero, posicionamentos, Advantage+); sem conta utilizável, locais viram códigos ISO. Escrita só dono/gestor, tudo logado (`publico.criar/editar/excluir`). O criador já lista todo preset `targeting`.
- **Métricas** (`/metricas`): contas multi + período; insights `time_increment=1` por conta no servidor, canView, um bloco por moeda (cards + gasto por dia).
- **Menu**: Públicos (após Biblioteca) e Métricas (Relatórios, antes de Histórico); teste atualizado.

## Migração nova
`supabase/migrations/0010_presets_created_at.sql` adiciona `presets.created_at`. Precisa ser aplicada no Supabase; sem ela a coluna "Criado em" mostra "—".

## Atalhos / limites
- Resultados em Métricas: compras (omni_purchase/purchase) senão cadastros, no total (conta não tem objetivo).
- Editar público preserva chaves não gerenciadas, mas substitui `flexible_spec` inteiro (comportamentos se perdem).
- Campanhas/Métricas: máx. 15 contas por consulta.
- Conta e período exigem "Aplicar" (recarrega da Meta); status/visão/busca filtram na hora.
- Não validado em navegador com dados reais da Meta.
