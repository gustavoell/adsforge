# Criar campanha — referência de fluxo (DirectAds, 2026-11-22)

Levantado navegando a conta do dono, só olhando. Ideia de fluxo e densidade; textos e
visual do AdsForge são próprios. Fora (burla): teste/aquecimento 1-1-1, randomização de
páginas "anti-spy", slots/pools, auto-retry de página e páginas reserva, "Somente Whites",
idiomas "anti-rejeição".

Capturas (referência visual):
- Passo 1: C:\Users\gugao\.claude\projects\C--ProgramData-Microsoft-Windows-Start-Menu-Programs-Rose\2ad27695-bfa4-4cc8-9a3d-a56f32abce24\tool-results\mcp-Claude_Browser-blob-1795369551100-insc9f.jpg
- Passo 2: ...\mcp-Claude_Browser-blob-1795369580696-ct80hn.jpg e (lance com campo extra) ...\mcp-Claude_Browser-blob-1795369586415-bprwcp.jpg
- Seletor de objetivo: ...\mcp-Claude_Browser-blob-1795369563972-070so1.jpg
- Passo 3: ...\mcp-Claude_Browser-blob-1795369607345-19ubq1.jpg, ...-1795369615475-sic6nq.jpg, ...-1795369615475-ygukrm.jpg
- Passo 4: ...\mcp-Claude_Browser-blob-1795369622535-ihxute.jpg, ...-1795369628276-g5z0je.jpg, ...-1795369636157-qsjzet.jpg
(pasta: C:\Users\gugao\.claude\projects\C--ProgramData-Microsoft-Windows-Start-Menu-Programs-Rose\2ad27695-bfa4-4cc8-9a3d-a56f32abce24\tool-results\)

## Moldura (todos os passos)
- Título "Criar campanha" + "Passo X de 4" embaixo, à esquerda. Ações no topo à direita
  (Escolher preset, Salvar rascunho, Voltar, Continuar) **e** barra no rodapé (Salvar
  rascunho, Voltar à esquerda; Próximo à direita; no último passo o botão vira "Criar
  campanha" **verde**).
- Coluna direita fixa em todos os passos: **Resumo** (Criativos, Conjuntos,
  Anúncios/conjunto, Anúncios, Total, Orçamento por campanha) e, embaixo, **Criativos
  selecionados (N)** com miniatura, nome, tipo e X para remover.
- Cartões de seção: fundo #141926, borda branca 7%, canto 14px; título da seção com ícone.
- Campos: fundo branco 4%, borda branca 13%, canto 8px. Transições de 150ms (cor, sombra).
- Botão "Gerar" em pílula roxa com brilho suave. Chaves (switch) azuis.

## Passo 1 — Criativos
- Padrão em **lista**: caixinha, miniatura, nome, "Imagem · 1254×1254 · 3,43 MB".
- Cabeçalho "Selecione os criativos" com contador em bolinha + "Remover seleção";
  alternar grade/lista; Google Drive; Enviar (destaque roxo).
- Busca + tipo; paginação "Exibir 20".

## Passo 2 — Campanha
- "Configurações da campanha" com botão do objetivo à direita ("🛒 Vendas ›") que abre
  **janela** com a lista de objetivos (ícone + nome; os indisponíveis com selo "Em breve";
  marcado com check) e um (i) de ajuda.
- Identificação: Contas de anúncio * (seletor suspenso) + Sincronizar.
- "Adicionar a uma campanha existente" com chave e explicação curta.
- Nome da campanha * com contador "N/400" e botão Gerar.
- Tipo de campanha (i): cartões com bolinha de rádio — CBO, ABO, Catálogo.
- Estratégia de lance (i): grade 2×2 com bolinha de rádio; ao escolher custo-alvo/lance
  máximo/ROAS aparece uma **caixa embutida** abaixo com o campo ("$ 100,00" + dica).
- Categoria especial: select + (i).
- Faixa âmbar "Publicar pausadas" com chave.
- **Sem orçamento neste passo.**

## Passo 3 — Conjuntos (cartões, nesta ordem)
1. **Configuração da estrutura**: chave "Mídias diferentes por conjunto" (i);
   Campanhas/criativo (com "= N camp." embaixo), Conjuntos/campanha, Anúncios/conjunto.
2. **Orçamento**: "Orçamento da campanha (moeda) *" + Diário/Vitalício; recolhível
   "Limites de gasto do conjunto".
3. **Nome do conjunto** + Gerar.
4. **Pixel de conversão** (+ Sincronizar): Meta de desempenho em cartões de rádio
   (Maximizar conversões [Recomendado] / Maximizar valor das conversões); "Pixel por conta"
   com contador "0/1 configurados", cada conta (nome, ID, "atualizado há X") com select
   obrigatório; dica: escolher um pixel pré-seleciona nas outras contas.
5. **Configurações de atribuição**: Clique (1 dia/7 dias), Visualização (1 dia/nenhum),
   Visualização engajada (nenhum/1 dia).
6. **Agendamento**: chave "Data de término"; fuso: cada conta vs fuso único; Início com
   botão "Agora" ou data/hora; Término; "Horários de veiculação" (exige vitalício + término).
7. **Público-alvo** com chave Advantage+ e "Usar público salvo": Controles (localizações em
   etiquetas + adicionar, excluir localização, idade mínima, idiomas em etiquetas, excluir
   públicos personalizados) e Sugestões (incluir públicos, faixa etária sugerida, gênero
   Todos/Masculino/Feminino, interesses, excluir interesses); **Alcance estimado** com botão
   "Calcular alcance".
8. **Configurações avançadas do conjunto**: Posicionamentos Advantage+ (chave);
   Dispositivos (celular/desktop); Sistema (Android e iOS / Android / iOS); Apenas Wi-Fi.

## Passo 4 — Anúncios
1. **Páginas**: página (e até 10 perfis do Instagram opcionais, em rodízio por anúncio) por conta.
2. **Nome do anúncio** (se vazio, usa o nome do arquivo) + Gerar.
3. **Conteúdo do anúncio**: chave "Variações de texto"; Texto principal com contador
   "0/125"; Título; Descrição; URL de destino *; Link de exibição; Botão (CTA) select.
4. **Configurações avançadas** (recolhível): **Parâmetros de URL** (UTM) com variáveis
   clicáveis da Meta ({{campaign.name}}, {{campaign.id}}, {{adset.name}}, {{adset.id}},
   {{ad.name}}, {{ad.id}}, {{placement}}, {{site_source_name}}).
- Botão final verde "Criar campanha".
