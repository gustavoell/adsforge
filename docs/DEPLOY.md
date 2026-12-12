# Guia de publicação do AdsForge

Este guia leva o sistema do seu computador para a internet, passo a passo. Você vai usar três serviços: **Supabase** (banco de dados, login e arquivos), **Meta for Developers** (a ligação com o Facebook) e **Railway** (onde o sistema roda). Reserve cerca de 1 a 2 horas. Peça ajuda a alguém técnico para os trechos que usam o terminal (são poucos).

Custos aproximados (quem paga é o dono do projeto): o Supabase tem plano grátis, mas para vídeos grandes e uso real o plano Pro custa cerca de US$ 25/mês. O Railway cobra por uso; dois serviços pequenos ficam em torno de US$ 5 a 15/mês. Os valores mudam, confira nos sites.

> Regra de ouro: guarde todas as chaves abaixo num gerenciador de senhas. Nunca envie por e-mail ou WhatsApp a quem não deve ter acesso.

## Ordem geral

1. Criar o projeto no Supabase e aplicar as migrations
2. Configurar o login (Auth) do Supabase
3. Ajustar o limite de upload (Storage)
4. Criar o app na Meta
5. Gerar a `ENCRYPTION_KEY`
6. Publicar no Railway (web + worker)
7. Conferir os endereços (APP_URL)
8. Primeiro acesso
9. Verificações manuais finais

O endereço público (`APP_URL`) só existe depois que o Railway gera o domínio. Por isso: no passo 6, gere primeiro o domínio do web, anote-o, e depois volte aos passos 2 e 4 para preencher o `APP_URL` onde for pedido.

---

## 1. Supabase: projeto e banco

1. Entre em https://supabase.com, crie uma conta e clique em **New project**.
2. Escolha um nome (ex.: `adsforge`), uma senha forte para o banco (guarde-a) e a região mais próxima (ex.: South America - São Paulo). Clique em **Create new project** e aguarde alguns minutos.
3. Anote três valores em **Project Settings (engrenagem) → API**:
   - **Project URL** vira `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** (em Project API keys) vira `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role** (clique em Reveal) vira `SUPABASE_SERVICE_ROLE_KEY`. **Nunca compartilhe esta chave nem a coloque em lugar público**: ela ignora todas as regras de segurança.

### Aplicar as migrations (na ordem!)

As migrations ficam na pasta `supabase/migrations/` do projeto. Elas criam as tabelas (como `members`, `connections`, `ad_accounts`, `bulk_jobs`, `bulk_items`, `member_settings`, `tutorial_ratings`, `tutorial_comments`, `help_article_feedback`, `relatorios`, `api_keys`, `api_key_activity`, `proxies`, `proxy_settings`, `connection_apps`, `page_pools`, `page_pool_items`, entre outras), as regras de segurança (RLS), o bucket privado `media` (já com os tipos aceitos: JPG, PNG, WEBP, MP4 e MOV) e as funções do banco (`claim_first_dono`, `claim_bulk_item`, `touch_bulk_item`, `recompute_bulk_job`, `created_per_day`, `account_volume`, `minhas_sessoes`, `encerrar_sessao`, `worker_conta`, `fail_pending_by_connection`, entre outras).

No Supabase, abra **SQL Editor → New query**. Para **cada arquivo abaixo, nesta ordem exata**, abra o arquivo no seu computador (Bloco de Notas), copie todo o conteúdo, cole no editor e clique em **Run**. Espere aparecer "Success" antes de passar ao próximo.

1. `0001_init.sql`
2. `0002_first_dono.sql`
3. `0003_sync_uniques.sql`
4. `0004_media.sql`
5. `0005_worker.sql`
6. `0006_publishing.sql`
7. `0007_fila_dashboard.sql`
8. `0008_hardening.sql`
9. `0009_app_connections.sql`
10. `0010_presets_created_at.sql`
11. `0011_fila_lixeira.sql`
12. `0012_erro_meta.sql`
13. `0013_lixeira_grafico_perfis_criado.sql`
14. `0014_perfil_nome_facebook.sql`
15. `0015_fila_nota_interna.sql`
16. `0016_contas_gasto_setup_volume.sql`
17. `0017_preferencias_membro.sql`
18. `0018_tutoriais_avaliacoes_ajuda_feedback.sql`
19. `0019_relatorios.sql`
20. `0020_paginas_categoria.sql`
21. `0021_sessoes.sql`
22. `0022_integracoes.sql`
23. `0023_proxies.sql`
24. `0024_protecao.sql`
25. `0025_connection_apps.sql`
26. `0026_paginas_pools_blacklist.sql`
27. `0027_contas_testada_aquecida.sql`
28. `0028_paginas_slots.sql`
29. `0029_indices_desempenho.sql`
30. `0030_mcp_escrita.sql`
31. `0031_midia_capa_video.sql`

Se algum der erro, **pare**, não pule para o próximo e peça ajuda com a mensagem de erro. Rodar o mesmo arquivo duas vezes costuma dar erro de "já existe": isso indica que ele já tinha sido aplicado.

**Atualizando uma instalação que já existe:** aplique só as migrations novas, na ordem, **antes** de publicar a versão nova do web e do worker. A partir da `0029` o worker usa as funções `worker_conta` e `fail_pending_by_connection` e falha sem elas; a partir da `0031` lê `media.thumbnail_media_id` (capa do vídeo) ao montar o criativo.

Confirme também em **Project Settings → API** (ou **Data API**) que a opção de expor as tabelas novas à API / os *default grants* está **ligada**. Se estiver desligada, o app não consegue ler as tabelas criadas pelas migrations.

Confirme: em **Storage** deve existir o bucket `media` (privado). Se não existir, crie-o em **New bucket**, com o nome `media` e a opção "Public bucket" **desligada**.

## 2. Supabase: configurar o login (Auth)

Em **Authentication** (menu da esquerda):

1. **Desligue o cadastro público ANTES do seu primeiro login.** Vá em **Sign In / Providers** (ou *Providers → Email*) e desative **Allow new users to sign up**. Motivo: a primeira pessoa que entra no sistema vira automaticamente o **dono**. Com o cadastro aberto, um estranho poderia chegar primeiro. Com ele fechado, só entra quem você criar ou convidar.
   - Crie o seu próprio usuário em **Authentication → Users → Add user → Create new user** (e-mail + senha, marque *Auto Confirm User*).
2. **URL Configuration**:
   - **Site URL** = o `APP_URL` (ex.: `https://adsforge-production.up.railway.app`, sem barra no final).
   - **Redirect URLs** (lista de permitidos), adicione:
     - `APP_URL/auth/confirm`
     - `APP_URL/definir-senha`

     (troque `APP_URL` pelo endereço real)
3. **Email Templates**: o link padrão do Supabase não funciona com o sistema. Edite dois modelos:
   - **Invite user**: o link deve ser
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
   - **Reset password**: o link deve ser
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`

   Exemplo de trecho do corpo do e-mail de convite:
   ```html
   <p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite">Aceitar convite</a></p>
   ```
   Clique em **Save** em cada modelo.
4. Aviso: o e-mail embutido do Supabase tem limite baixo de envios por hora. Para uma equipe pequena serve; se convidar muita gente de uma vez e falhar, configure um SMTP próprio em **Authentication → SMTP Settings**.

## 3. Supabase: limite de upload (vídeos)

O sistema aceita vídeos de até 4 GB, mas o Supabase tem um limite global de upload (padrão 50 MB) que vale por cima do bucket.

1. Vá em **Storage → Settings** (ou **Project Settings → Storage**).
2. Em **Upload file size limit**, aumente o valor (ex.: 4 GB).
3. Atenção: o plano grátis não permite subir esse limite (fica em 50 MB), e o máximo depende do plano contratado. Se o seu plano limitar, o teto real será o do plano, não os 4 GB do sistema.

## 4. Meta: criar o app

1. Entre em https://developers.facebook.com com o Facebook que administra seus negócios. Clique em **Meus Apps → Criar app** (ou use um app que você já tenha).
2. Tipo de app: **Empresa (Business)**. Dê um nome e conclua.
3. No painel do app, em **Adicionar produto**, inclua:
   - **Login do Facebook** (ou *Facebook Login for Business*)
   - **API de Marketing** (Marketing API)
4. Em **Login do Facebook → Configurações**, no campo **URIs de redirecionamento do OAuth válidos**, coloque exatamente:
   `APP_URL/api/meta/oauth/callback`
   (ex.: `https://adsforge-production.up.railway.app/api/meta/oauth/callback`). Salve.
5. Em **Configurações do app → Básico**, anote:
   - **ID do aplicativo** vira `META_APP_ID`
   - **Chave secreta do aplicativo** (clique em Mostrar) vira `META_APP_SECRET` (segredo, não compartilhe)
6. **Permissões** que o sistema pede no login: `ads_management`, `ads_read`, `business_management`, `pages_show_list`, `pages_read_engagement`, `pages_manage_ads`, `instagram_basic`.

   **Confira qual login o seu app mostra** (o app tipo Empresa costuma ter o *Facebook Login for Business*), e siga a opção que corresponde:
   - **Login do Facebook para Empresas:** ele não aceita a lista de permissões; usa uma *configuração*. Em **Login do Facebook para Empresas → Configurações**, crie uma configuração (tipo "Token de acesso do usuário") com **as mesmas permissões acima**, copie o **ID da configuração** e coloque na variável `META_LOGIN_CONFIG_ID` (nos dois serviços do Railway).
   - **Login do Facebook clássico:** deixe `META_LOGIN_CONFIG_ID` vazia; o sistema envia a lista de permissões.

   Se não tiver certeza de qual é o seu, tente conectar um perfil: se a Meta reclamar de `scope` ou pedir `config_id`, use a primeira opção.
7. **Acesso padrão (importante):** enquanto o app tiver só acesso padrão (sem Análise do app / App Review), **cada perfil do Facebook que for conectado precisa estar cadastrado no app**. Vá em **Funções do app (App Roles) → Funções**, adicione cada pessoa como **Desenvolvedor** ou **Testador**, e ela precisa aceitar o convite em https://developers.facebook.com/requests. Sem isso o login com o Facebook falha para essa pessoa.
8. Opcional, mais segurança: em **Configurações do app → Avançado**, ative **Exigir chave secreta do app** (Require App Secret). O sistema já envia a prova (`appsecret_proof`) em todas as chamadas.

### Alternativa: usuário do sistema (System User)

Útil para uma conexão estável que não depende de uma pessoa. No **Gerenciador de Negócios** (https://business.facebook.com/settings):

1. **Usuários → Usuários do sistema → Adicionar**; dê um nome e a função Admin.
2. Atribua a ele as contas de anúncio, as páginas e o app (**Adicionar ativos**).
3. Para anúncios com posicionamento no Instagram, atribua também a **conta do Instagram** ao usuário do sistema (**Adicionar ativos → Contas do Instagram**) e inclua a permissão `instagram_basic` no token.
4. **Gerar novo token**, escolha o seu app e marque `ads_management`, `ads_read`, `business_management` e as permissões `pages_*` (`pages_show_list`, `pages_read_engagement`, `pages_manage_ads`).
5. Copie o token e o **ID da BM** (Configurações do negócio → Informações do negócio). No sistema, use **Conexões → Adicionar usuário do sistema**.

## 5. Gerar a ENCRYPTION_KEY

Os tokens do Facebook ficam guardados criptografados no banco com esta chave. No terminal (com Node instalado):

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Copie a linha que aparecer: é a sua `ENCRYPTION_KEY`.

> **Nunca perca nem troque esta chave.** Se mudar, todos os tokens já guardados ficam ilegíveis e será preciso reconectar todas as contas. Guarde uma cópia no gerenciador de senhas.

## 6. Railway: publicar web e worker

O sistema tem **duas partes** que rodam do mesmo código: o **web** (as telas) e o **worker** (quem de fato cria as campanhas na Meta, em segundo plano). As duas precisam estar no ar.

1. Coloque o código num repositório privado no GitHub.
2. Entre em https://railway.com, crie uma conta e clique em **New Project → Deploy from GitHub repo**; escolha o repositório. Isso cria o primeiro serviço.
O Railway monta os dois serviços com o `Dockerfile` da raiz (o `railway.json` já escolhe esse modo). A mesma imagem traz o web e o worker; só o comando de início muda.

3. **Serviço web** (clique nele → **Settings**):
   - Build Command e Start Command: **deixe os dois vazios** (a imagem já sabe iniciar o web). Se havia `npm run build` ou `npm start` de uma configuração antiga, apague.
   - Em **Networking → Generate Domain**, crie o endereço público. Esse endereço é o seu `APP_URL` (com `https://`, sem barra no final).
4. **Serviço worker**: no mesmo projeto, **New → GitHub Repo** (o mesmo repositório) para criar o segundo serviço. Em **Settings**:
   - Start Command: `/nodejs/bin/node worker.mjs` (exatamente assim; a imagem não tem `npm`). Build Command: vazio.
   - Não precisa de domínio público nem de healthcheck.
   - Em **Settings → Deploy**, ajuste o tempo de encerramento (*draining / teardown time*) para **300 segundos ou mais**, e **não faça redeploy do worker enquanto um lote estiver rodando** (o item em andamento precisa terminar antes de o processo ser encerrado).
   - **Use exatamente 1 instância** (o padrão). O limite por conta e a proteção contra duplicação foram pensados para um worker só. Mais instâncias são seguras, mas mais difíceis de acompanhar: use 1.
5. **Variáveis** (aba **Variables**), nos **dois** serviços, com os mesmos valores:

   | Variável | De onde vem |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase, passo 1 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase, passo 1 |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase, passo 1 (segredo) |
   | `META_APP_ID` | Meta, passo 4 |
   | `META_APP_SECRET` | Meta, passo 4 (segredo) |
   | `ENCRYPTION_KEY` | passo 5 (segredo; igual nos dois!) |
   | `APP_URL` | endereço gerado pelo Railway, ex.: `https://adsforge-production.up.railway.app` |

   Dica: as variáveis `NEXT_PUBLIC_*` são embutidas no momento do build (o `Dockerfile` as recebe como `ARG`). Se alterar uma delas depois, faça um novo deploy do web. As demais (segredos) só são lidas com o sistema rodando e nunca entram na imagem.
6. Faça o deploy dos dois serviços e acompanhe em **Deployments → View logs**. No worker deve aparecer `[worker] started`.

O arquivo `railway.json` na raiz do projeto já define o build pelo `Dockerfile` e o reinício automático em caso de falha.

## 6b. Alternativa: servidor próprio com Docker

Para rodar num servidor (VPS) com Docker em vez do Railway, use o `compose.yaml` da raiz:

1. Copie o `.env.example` para `.env` e preencha com os mesmos valores da tabela acima.
2. Rode `docker compose up -d --build --wait`. O comando só termina quando o web responde (`healthy`).
3. O web fica em `127.0.0.1:3000`, visível só no próprio servidor (troque a porta com `ADSFORGE_PORT`). Coloque na frente um proxy com HTTPS (Caddy, nginx ou Traefik): a Meta exige `https` no endereço de retorno do login.
4. Para atualizar: `git pull` e de novo `docker compose up -d --build --wait`. O worker tem até 300 segundos para terminar o item em andamento antes de ser encerrado.

Os dois containers rodam sem root, com o disco somente leitura e limites de memória (web 512 MB, worker 384 MB) e CPU. Os logs giram sozinhos (3 arquivos de 10 MB por serviço): veja com `docker compose logs -f worker`.

Para desenvolver dentro do Docker (opcional; `npm run dev` continua funcionando): `docker compose -f compose.dev.yaml up --watch`. Ele lê o `.env.local` e atualiza o container a cada arquivo salvo em `src/`, `public/` e `worker/`. Atenção: o worker de dev publica na Meta usando as contas do banco que o `.env.local` aponta.

## 7. Conferir os endereços

Com o `APP_URL` real em mãos, confira:

- Supabase → Authentication → URL Configuration: Site URL e as duas Redirect URLs (passo 2).
- Meta → Login do Facebook → URI de redirecionamento: `APP_URL/api/meta/oauth/callback` (passo 4).
- Railway: `APP_URL` igual nos dois serviços (se mudou, faça novo deploy).

## 8. Primeiro acesso

1. Abra o `APP_URL` e entre com o usuário que você criou no passo 2. Quem entra primeiro vira o **dono** automaticamente.
2. Vá em **Configurações → Equipe**, digite o e-mail de cada pessoa e clique em **Convidar**. Cada uma recebe um e-mail para definir a senha.
3. Em **Conexões**, conecte o perfil do Facebook (e/ou o usuário do sistema).

## 9. Verificações manuais finais

Estas verificações não puderam ser feitas durante o desenvolvimento, porque dependem do ambiente real. Faça nesta ordem e anote o que falhar:

1. **Links de e-mail:** convide um membro de teste, aceite e defina a senha; use "esqueci a senha" e redefina. Confirme que os links abrem o sistema (e não uma página de erro).
2. **Conectar perfil do Facebook** (Conexões → Conectar perfil do Facebook; lembre de cadastrar a pessoa como testadora/desenvolvedora no app).
3. **Conectar um usuário do sistema** (se for usar).
4. **Sincronizar** as contas (botão Sincronizar na conexão) e ver as contas, páginas e perfis do Instagram aparecerem.
5. **Mídia:** subir uma imagem e um vídeo (teste um vídeo maior que 50 MB para validar o passo 3).
6. **Lote de teste:** crie um lote pequeno (1 conta × 2 criativos). Abra o **Gerenciador de Anúncios da Meta** e confirme que campanha, conjunto e anúncios aparecem **PAUSADOS** e corretos. Só então ative.
7. **Campanhas:** na tela Campanhas, pause, ative e altere o orçamento de uma campanha de teste e confira na Meta.
8. **Busca de público:** teste a busca de localizações e interesses ao montar um conjunto (o formato das respostas da Meta para geo/interesses ainda não foi validado contra a API real).
9. **Conta não liberada:** entre como gestor sem acesso a uma conta, abra a conta pelo endereço (URL) ou tente chamar uma ação dela; deve aparecer nada ou erro 403.
10. **Token vencido no meio do lote:** com um lote de teste rodando, revogue (ou deixe vencer) o token do perfil; os itens pendentes devem mostrar "Reconecte…". Reconecte em Conexões e use **Tentar de novo**: os itens devem ser criados.
11. **Worker parado no meio:** com um lote de teste rodando, pare o worker, espere **mais de 10 minutos**, reinicie e confira no Gerenciador de Anúncios que **não há duplicados** (isso exercita a busca por nome).
12. **Regras automáticas:** em Configurações → Automação, crie uma regra de cada modelo numa conta de teste (deixe desativada) e confira no Gerenciador de Anúncios → Regras que a Meta aceitou.
13. **Pré-visualização:** no Resumo do assistente, clique em **Pré-visualizar** e confira as abas Feed, Stories e Reels.
14. **MCP com escrita:** como dono, crie uma chave com "Permitir escrita" em Configurações → Integrações; pause e reative (com `confirmar: true`) uma campanha de teste criada pelo AdsForge.
15. **Fila:** acompanhe o lote na tela Fila; se travar, veja os logs do serviço worker no Railway.

## Problemas comuns

- **Não consigo entrar / o link do e-mail dá erro:** revise os modelos de e-mail e as Redirect URLs (passo 2).
- **Login do Facebook falha:** o perfil não foi adicionado como testador/desenvolvedor, ou o URI de redirecionamento não confere caractere por caractere.
- **Contas conectadas com erro de token ilegível:** a `ENCRYPTION_KEY` foi alterada. Restaure a original ou reconecte tudo.
- **Campanhas não saem da fila:** o serviço worker não está rodando ou está sem as variáveis.
- **Upload de vídeo falha:** limite de upload do Supabase (passo 3) ou do plano.
