# Mapa de funcionalidades (referência: DirectAds, 2026-11-22)

Levantado navegando a conta DirectAds do dono, só olhando (nada salvo). Serve de
**ideia de fluxo**: o AdsForge usa nomes, textos e desenho próprios. O "white" (cloaking)
fica fora: não há tela de Criativos White, filtro "Somente Whites" nem marcação de mídia
como White (os *placeholders* visuais foram removidos, #13). Entraram, com regras próprias:
proxies cadastrados pelo usuário (com bloqueio opcional contra vazamento de IP), proteção
Anti-Spy/Anti-Clone defensiva das páginas de destino, vários apps por perfil, blacklist e
pools de páginas e o status Testada/Aquecida das contas (notas "AdsForge:" abaixo).

## Padrões gerais de tela
- Tema escuro azul-marinho; cartão grande por tela com ícone + título + subtítulo
  ("4 contas • 4 ativas") e botões de ação no canto direito (primário azul).
- Abas sublinhadas logo abaixo do título (ex.: Contas / Arquivadas).
- Cartões de números (KPI) no topo de várias telas (ex.: Total de contas, Total investido;
  Na fila / Processando / Criados / Com falha).
- Barra de filtros: busca larga + selects (status, moeda, origem…).
- Tabela com: "1 a N de N", "Por página [50]", botão **Colunas (x/y)** para escolher
  colunas, paginação ‹ 1/1 ›, cabeçalhos em letra miúda com ordenação.
- Estado vazio: ícone, frase curta e botão de ação.
- Topo: título da tela à esquerda; à direita sino de notificações, tema, avatar.
- Janelas (modais) com passo a passo à esquerda (stepper vertical) e conteúdo à direita,
  botões Voltar / Próximo no rodapé.

## Perfis do Facebook (AdsForge: Conexões)
- Contador "1 de 50"; alternar **Cartões / Lista**; recarregar; **Conectar novo**.
- Cartão do perfil: foto, nome, selo do tipo (Perfil / Usuário do sistema), selo "Em uso",
  nº de contas de anúncio, apps e páginas, última sincronização, "Permissões completas"
  com chips (Gerenciar anúncios, Ler anúncios, Gerenciar negócios), botões **Editar**,
  **Sincronizar** e lixeira.
- **Conectar novo** = janela com passos. No passo de credenciais, dois cartões para escolher:
  - **Usuário do sistema** — só o token (recomendado para estabilidade).
  - **App do Facebook** — App ID + App Secret (com olho para mostrar) + Token de acesso
    (gerado no Graph API Explorer), com links de ajuda para developers.facebook.com.
  - Botão final "Validar credenciais e sincronizar".
  - Passo inicial de Proxy: escolher entre proxy cadastrado, proxy personalizado (`HTTP`, `HTTPS`, `SOCKS4`, `SOCKS5`) ou sem proxy.
- AdsForge: cada perfil aceita **vários apps** (adicionar, validar, trocar token, definir
  padrão, ativar/desativar, remover); as chamadas alternam entre os apps ativos.

## Contas de anúncio
- KPIs: Total de contas, Total investido.
- Abas: Contas / Arquivadas.
- Filtros: busca (nome, ID, apelido), status, moeda, origem (própria/cliente).
- Colunas: Conta (+ nome da BM e aviso "Pagamento não verificado"), ID, Apelido, Origem,
  Status, Setup, Moeda, Fuso, Gasto total, Gasto hoje, Gasto ontem, Teto de gastos,
  Saldo, Última sincronização.
- AdsForge: status **Testada** / **Aquecida** marcado à mão (com nota), filtro por esse status
  e campanha de teste controlada sempre pausada.
- Ações: Importar apelidos (CSV), recarregar, Conectar.

## Campanhas
- Filtros no topo: selecionar contas, período (hoje…), status, "Anúncios reprovados",
  busca por nome/ID; alternar **Abas / Árvore**; Duplicações; **Nova campanha**.
- **Visões** rápidas em chips com contador: Todos, Gastando, Sem entrega (+ Salvar visão).
- Abas com contador: Campanhas / Conjuntos / Anúncios; botão **Detalhamento**.
- Tabela com Colunas (15/37): Campanha, Veiculação, Orçamento, Lance, Vendas, Alcance,
  Impressões, Custo por venda, Gasto, Frequência, CTR, CPC, Cliques, Cliques no link…

## Páginas
- Filtros: busca, status, origem, "aptas na conta"; Buscar via API (sincronizar);
  Sincronizar Slots (limite oficial de anúncios por página via `ads_volume`, só dono).
- Colunas: Página (+ID e foto), Slots Disponíveis (livres / limite), Status (verificada), Categoria, Tipo de acesso
  (perfil/BM), Origem/Acesso (qual conexão), Origem (API).
- AdsForge: **blacklist** de páginas e **pools de páginas**; no passo Anúncios do criador dá
  para usar um pool com rodízio por anúncio ou por conjunto.

## Fila de processamento
- KPIs: Anúncios na fila, Processando, Criados, Com falha.
- Abas: Todos, Rascunhos, Na fila, Processando, Concluídos, Com falha, Lixeira.
- Filtros: busca (id, nome, conta), tipo, lance, classe de erro, ordenar (mais recentes).
- Exportar CSV; **Reutilizar configuração** de um lote (abre o criador preenchido).
- Estado vazio: "Nenhum processamento por aqui".

## Biblioteca de mídia
- Painel de **pastas** à esquerda (Todas as mídias, criar pasta).
- Busca, tipo (todos/imagem/vídeo), **Grade / Lista**, contadores (arquivos, imagens, vídeos),
  aviso de limites de envio, seleção por checkbox e Shift+clique, paginação (25).
- Botões: Google Drive, **Enviar mídia**.

## Públicos
- Públicos salvos (segmentação reutilizável): KPIs Total, Mais utilizado, Último criado;
  **Novo público**; estado vazio com "Criar primeiro público".

## Catálogo (fase 2)
- Lista de catálogos por BM (filtro), Atualizar catálogos, Novo catálogo.

## Métricas (Analytics)
- Selecionar contas + período (Últimos 7 dias); métricas agregadas; estado vazio
  "Selecione uma conta".

## Criar campanha (4 passos)
- Barra de passos no topo: Criativos → Campanha → Conjuntos → Anúncios, com % de progresso.
- Rodapé fixo: **Salvar rascunho**, Voltar, **Próximo**.
- **Criativos**: grade/lista, busca, tipo, Google Drive, Enviar; paginação; estado vazio com
  atalhos (Drive, Enviar, Ir para biblioteca).
- **Campanha**: objetivo em cartões (Vendas, Reconhecimento, Cadastros, Tráfego); tipo
  **CBO / ABO**; conta(s) de anúncio; orçamento; estratégia de lance (Volume mais alto,
  Meta de custo por resultado, Limite de lance, Meta de ROAS — Reconhecimento só volume,
  Cadastros sem ROAS); nome com botão **Gerar** (nomenclatura); Publicar ativas / pausadas.
- **Conjuntos**: Estrutura (quantos conjuntos por campanha, quantos anúncios por conjunto);
  pixel com **Recarregar**; meta de desempenho; atribuição; público; posicionamentos;
  agendamento.
- **Anúncios**: página; texto principal; título; chamada para ação; URL de destino;
  link de exibição (opcional).
- **Resumo** e botão "Criar campanha" / "Criar N campanhas" → abre a Fila.

## Dashboard
- "Bem-vindo, Nome" + data por extenso.
- KPIs: Contas ativas (x / y), Produtividade (anúncios criados, esta semana),
  Taxa de aprovação, Slots de página (livres / limite das páginas sincronizadas fora da blacklist).
- Gráfico "Campanhas criadas" com 90 / 30 / 7 dias.
- Painel de alertas ("Tudo certo! Nenhum alerta no momento").
- Atividade recente (Ver todas).
