# AdsForge — documento do projeto

Data: 2026-11-22 · Status: rascunho para aprovação

## 1. Intenção (o porquê)

O dono usa a DirectAds (SaaS pago por mês) para operar Meta Ads e tem um sistema
próprio, o Painel Meta (Python, roda no PC dele, um token só). Ele quer um sistema
**próprio**, com o mesmo conjunto de funções legítimas da DirectAds, para **ele e a
equipe dele** usarem pela internet. Não é para vender a terceiros.

Com o tempo, o AdsForge **substitui o Painel Meta**: as funções do Painel Meta são
trazidas para cá e o Painel Meta é aposentado.

Sucesso = a equipe cria e gerencia campanhas em várias contas e BMs pelo AdsForge,
sem precisar da DirectAds, e o dono cancela a assinatura dela.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Login da equipe com papéis (dono, gestor, visualizador).
- Conectar perfis do Facebook e BMs pela API oficial da Meta e sincronizar contas de
  anúncio, páginas, Instagram, pixels, catálogos e públicos.
- **Criação de campanhas em massa:** uma configuração → muitas campanhas, em várias
  contas/BMs ao mesmo tempo, com fila, progresso, rascunho e nova tentativa.
- Presets reutilizáveis: nomenclatura (com variáveis), textos, segmentação e
  campanha completa.
- Biblioteca de mídia com pastas, upload e importação do Google Drive.
- Edição e duplicação em massa (status, orçamento, lance).
- Dashboard de gasto e resultados por conta/campanha e relatórios.
- Histórico de quem fez o quê.

**Não-objetivos (fora do projeto)**
- Cobrança, planos, créditos, Stripe, página de vendas, programa de parceiros.
- App Review avançado da Meta (uso interno; ver Restrições).
- App de celular.

**Anti-objetivos (se acontecer, falhou mesmo funcionando)**
- Qualquer coisa para contornar a revisão da Meta: troca de
  criativo depois de aprovado ("white creatives"), rodízio de páginas para driblar
  bloqueio, aquecimento de conta, reenvio automático de reprovado com troca de
  criativo. **Não entra, nem como opção escondida.** (Proxies externos cadastrados
  pelo próprio usuário são permitidos para roteamento de saída sem vazamento de IP.)
- Campanha ligada por acidente gastando dinheiro: toda criação em massa nasce
  **pausada**, a não ser que a pessoa marque "ativar ao publicar" e confirme.
- Token da Meta vazado: tokens nunca vão para o navegador e ficam criptografados no
  banco.
- Perder o rastro de uma ação: toda escrita na Meta fica no histórico com autor,
  hora, alvo e resultado.
- Estourar o limite de chamadas da Meta e travar as contas da equipe.

## 3. Restrições

- **Meta:** usa só a Marketing API oficial. Uso interno → o app da Meta fica com
  acesso padrão; cada membro da equipe que conectar o próprio Facebook é adicionado
  como função no app (desenvolvedor/testador), ou a equipe usa **usuário do sistema**
  da BM. Respeitar limites de chamada (cabeçalhos `x-business-use-case-usage` /
  `x-ad-account-usage`) com espera e nova tentativa.
- **Idioma:** interface em português do Brasil; moeda e fuso de cada conta respeitados.
- **Custo de hospedagem:** baixo (dezenas de dólares/mês), pago pelo dono.
- **Equipe:** pequena (até ~20 pessoas). Não precisa escalar para milhares.
- **Marca:** nome, logo, textos e visual **próprios**. Nada copiado da DirectAds
  (nem textos, nem layout idêntico, nem código).

## 4. Abordagens consideradas

| Abordagem | Prós | Contras |
|---|---|---|
| A. Evoluir o Painel Meta e pôr online | Reaproveita o que existe | Base em arquivos JSON e um token; para equipe online teria que trocar a fundação inteira |
| **B. Sistema novo, feito para web e equipe (escolhida)** | Fundação certa (banco, login, fila); cara de SaaS profissional; substitui o Painel Meta | Mais trabalho; refaz funções do Painel Meta |
| C. Painel Meta só na rede do escritório | Simples e seguro | Não atende quem trabalha fora; mantém a base limitada |

**Escolha do dono: B.** Motivo: tempo não é problema, e a fundação do Painel Meta
não serve para uso em equipe pela internet.

## 5. Decisões de como construir (escolhas do assistente, o dono pode mudar)

- **Nome:** AdsForge (sugestão do assistente; trocar é barato até o deploy).
- **Telas:** Next.js (App Router) + TypeScript + Tailwind + shadcn/ui.
- **Banco, login e arquivos:** Supabase (Postgres, Auth com e-mail/senha e convite,
  Storage para mídia). Permissões por linha (RLS) por organização.
- **Fila de execução:** um processo separado (worker Node) que pega tarefas no
  Postgres e chama a Meta. As telas só criam tarefas e mostram o progresso.
- **Hospedagem:** Vercel ou Railway para as telas, Railway para o worker, Supabase
  gerenciado.
- **Tokens:** guardados criptografados (chave fora do banco); só o servidor e o
  worker leem.
- **Uma organização** (a empresa do dono), com papéis: dono, gestor, visualizador.
  Gestor e visualizador só veem as BMs/contas que o dono liberar para eles.
- **Conexões com a Meta (decisão do dono): dois tipos, lado a lado, como na
  DirectAds.**
  1. **Perfil do Facebook** — login com Facebook (OAuth) pelo app da Meta do dono;
     o sistema troca pelo token de longa duração, lista as BMs e contas que o perfil
     enxerga e avisa quando o token vence ou cai ("reconectar").
  2. **Usuário do sistema da BM** — colar token + ID da BM; o sistema confere antes
     de guardar (como o Painel Meta, API v27).
  Os dois aparecem na tela "Perfis / Conexões" com nome, tipo, saúde e contas.
  Cada conta de anúncio fica ligada a uma conexão; toda ação usa o token dessa
  conexão; o histórico grava o membro do AdsForge que agiu. Tokens pertencem à
  organização; só dono cadastra/remove conexão e proxies. Cada conexão pode usar
  proxy próprio (`HTTP`/`HTTPS`/`SOCKS4`/`SOCKS5`) com bloqueio anti-vazamento de IP.
- **Google Drive:** importar por link compartilhado (sem login Google), para evitar
  a verificação de app do Google.
- **Escopo (decisão do dono): paridade de funções com a DirectAds**, tirando só o
  que burla a revisão da Meta (seção 2, anti-objetivos). Ver a lista completa na
  seção 11.
- **Visual:** mesma organização de telas que a equipe já conhece (menu lateral com
  as mesmas seções, criador em 4 passos, fila, biblioteca), mas **marca, cores,
  logo, ícones e textos próprios**. Não copiar CSS, textos, imagens nem código
  deles — evita problema legal para o dono.
- **Painel Meta durante a transição:** os dois podem mexer nas mesmas contas; a Meta
  é a fonte da verdade (o AdsForge sempre relê antes de mostrar). Na fase 3 um
  importador traz presets, metas, regras e kits dos JSON do Painel Meta.

## 6. O que entra, por fase

**Fase 1 — base (para já usar no dia a dia)**
1. Login, convite de membro, papéis e liberação de contas por membro.
2. Conectar Facebook (OAuth) e/ou token de usuário do sistema; sincronizar BMs,
   contas, páginas, Instagram, pixels. Saúde da conexão (token vencido, conta
   desativada, sem pagamento).
3. Biblioteca de mídia (pastas, upload, Google Drive).
4. Presets: nomenclatura com variáveis (`{conta}`, `{data}`, `{n}`, `{criativo}`…),
   textos, segmentação, campanha completa.
5. **Criação em massa** (modelo a confirmar com o dono — ver seção 9): escolher contas → página/pixel por conta → objetivo,
   orçamento, segmentação, criativos e textos → prévia de quantas campanhas,
   conjuntos e anúncios serão criados e com quais nomes → publicar. Fila com
   progresso por item, erro legível, nova tentativa do que falhou, rascunho salvo.
6. Gerenciador: lista de campanhas/conjuntos/anúncios de várias contas, ligar/pausar,
   mudar orçamento, gasto e resultados por período.
7. Histórico de atividades.

**Fase 2 — escala**
- Edição em massa (status, orçamento em % ou valor, lance) e duplicação em massa
  entre contas.
- Dashboard (gasto hoje/7/30 dias, por conta, gráfico diário) e relatório por cliente
  (PDF).
- Públicos (personalizado, semelhante, salvo), compartilhar pixel entre contas.
- Catálogos e conjuntos de produtos; formulários de lead.
- Limites por conta (ex.: teto de anúncios, aviso de cota da Meta).

**Fase 3 — trazer o Painel Meta e aposentá-lo**
- Radar (alertas de conta, reprovado com motivo e link "corrigir na Meta", gasto sem
  resultado, CTR baixo, frequência alta, gasto disparando).
- Regras automáticas com sugestão e confirmação.
- Criativos com métricas (hook/hold rate, ROAS) e etiquetas.
- Metas/KPIs, ritmo do mês, rastreamento de ROI (vendas BuyGoods × gasto).
- Gestão de acessos da BM (kits de acesso, copiar acessos).
- Assistente com Claude (opcional, depois).

## 7. Deixado para quem constrói

- Estrutura de pastas, nomes de tabelas, biblioteca de fila (ex.: pg-boss ou tabela
  própria), versão da Graph API (usar a mais recente estável).
- Detalhes visuais (paleta, logo) desde que sejam próprios, sóbrios, tema claro e
  escuro, e acessíveis.
- Testes: lógica de nomenclatura, montagem do lote, fila/nova tentativa e
  permissões precisam de testes automatizados; a chamada real à Meta é testada com
  uma conta de teste.

## 8. Calls feitas pelo assistente (para o dono conferir)

- Nome AdsForge.
- Campanhas em massa nascem pausadas por padrão.
- Fases 1 → 2 → 3, nessa ordem.
- Stack Next.js + Supabase + worker no Railway.
- Uma organização só, com papéis dono/gestor/visualizador.
- Perfil conectado via OAuth precisa estar como função (testador/desenvolvedor) no
  app da Meta do dono enquanto o app tiver só acesso padrão.
- Google Drive por link compartilhado.

## 9. Modelo da criação em massa (visto na conta DirectAds do dono, 2026-11-22)

Assistente em 4 passos: **Criativos → Campanha → Conjuntos → Anúncios**, com
"Salvar rascunho" em qualquer passo.

- **Contas:** marcar várias contas (até 100) num lote só. A configuração vale para
  todas; por conta só muda: página(s), pixel, públicos, link de destino e nome.
- **Nível do criativo** (decide como multiplica):
  - `CAMPANHA`: cada criativo vira N campanhas;
  - `CONJUNTO`: cada criativo vira um conjunto dentro da campanha;
  - `ANÚNCIO`: os criativos viram anúncios dentro do(s) conjunto(s);
  - grupos de mídia diferentes por conjunto (grupo 1 no conjunto 1, grupo 2 no 2…).
- **Quantidades:** nº de campanhas, conjuntos por campanha e anúncios por conjunto;
  a prévia mostra o total e o orçamento somado antes de publicar.
- **Orçamento:** CBO (na campanha) ou ABO (no conjunto); estratégia de lance
  (menor custo, custo-alvo, lance máximo, ROAS mínimo — as que exigem meta pedem o
  valor antes de publicar).
- **Objetivos na fase 1:** Vendas, Tráfego, Reconhecimento e Cadastros (no site).
  Fase 2: formulário instantâneo e catálogo (Advantage+ catálogo).
- **Textos:** várias opções de texto principal, título e descrição; opção de
  personalizar cada anúncio individualmente.
- **Público:** locais (país/região/cidade), idade, gênero, idiomas, interesses,
  públicos personalizados/semelhantes, Advantage+ público, posicionamentos.
- **Extras:** agendar início/fim; anexar a uma campanha que já existe; nomes
  longos (limite da Meta de 400 bytes) encurtados com aviso; versões do anúncio em
  vários idiomas (fase 2).
- **Fora (burla):** imagem "white" que troca depois (atraso de imagem/vídeo),
  rodízio de páginas "anti-spy", filtro "Somente Whites".

**Tamanho hoje:** 1 BM, 4 contas ativas, 1 página. Fila com poucos trabalhadores
em paralelo e respeito ao limite por conta é suficiente.

## 10. Respostas do dono

- Conexão: quer **perfil do Facebook e usuário do sistema**, os dois (seção 5).
- Escopo: **todas as funções** da DirectAds, menos as de burla (seção 11).

## 11. Paridade com a DirectAds (menu e funções)

Menu lateral do AdsForge, na mesma ordem da DirectAds:

| Tela | O que faz | Fase |
|---|---|---|
| Criar campanha (botão) | Criador em massa em 4 passos (seção 9) | 1 |
| Dashboard | Contas ativas, produtividade (campanhas/anúncios criados por período), taxa de aprovação, alertas, atividade recente | 1 |
| Perfis / Conexões | Perfis do Facebook e usuários do sistema; saúde do token; reconectar; sincronizar | 1 |
| Contas de anúncio | Status, gasto, saldo, pagamento, moeda/fuso, apelido, arquivar, marcar própria/cliente, saúde e alertas | 1 |
| Campanhas | Lista de várias contas; ligar/pausar, orçamento, lance, duplicar, excluir; abrir conjuntos e anúncios; anúncios reprovados com motivo | 1 |
| Páginas | Páginas e Instagram por conexão; checar se a página pode anunciar | 1 |
| Fila de processamento | Lotes (criação, edição, duplicação, limpeza) com progresso, erro por item, nova tentativa, cancelar, lixeira | 1 |
| Biblioteca de mídia | Pastas, upload, Google Drive por link, importar por URL, miniatura de vídeo, status de processamento | 1 |
| Presets | Campanha completa, nomenclatura com variáveis, textos, segmentação | 1 |
| Edição em massa | Status, orçamento, lance em muitas campanhas/conjuntos/anúncios | 2 |
| Duplicação em massa | Duplicar campanhas entre contas | 2 |
| Limpeza | Excluir em massa campanhas/anúncios antigos, com prévia | 2 |
| Públicos | Personalizado, semelhante, salvo; sugestões de interesse; estimativa de alcance | 2 |
| Catálogo | Catálogos, produtos, conjuntos de produtos, favoritos; campanha de catálogo no criador | 2 |
| Pixels | Listar, compartilhar pixel com contas/BMs, conversões | 2 |
| Formulários de lead | Criar e listar formulários instantâneos | 2 |
| Versões por idioma | Anúncio em vários idiomas; tradução e geração de textos com IA | 2 |
| Analytics / Relatórios | Gasto e resultados por conta/campanha/período; quebra por métrica; exportar CSV | 2 |
| Auditor | Checagem das contas (pagamento, limites, reprovados, problemas de configuração) | 2 |
| Configurações | Perfil, senha, equipe e papéis, notificações, integrações | 1 |
| Tutoriais / Ajuda | Vídeos e artigos próprios (escritos do zero) | 3 |
| Funções do Painel Meta | Radar, regras, criativos, metas, ROI, acessos da BM (seção 6, fase 3) | 3 |

**Não entram (burla):** proxies (WebShare), "white creatives" e atraso de imagem/
vídeo, rodízio de páginas / page pools "anti-spy", aquecimento de conta, recuperação
automática de reprovado com troca de criativo, filtro "Somente Whites".
**Não entram (não servem para uso interno):** cobrança, créditos, planos, indicação,
parceiros, admin de clientes, extensão de Chrome.
