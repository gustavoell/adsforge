<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AdsForge

Ferramenta interna em português (`pt-BR`) para criação em massa e gestão de campanhas no Meta Ads (Graph API `v27.0`), composta por dois serviços executados a partir do mesmo repositório: aplicação web **Next.js** e **worker** de fila em segundo plano.

## Stack e configuração

- **Framework web:** Next.js `16.4.6` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`, `experimental.authInterrupts` e `staleTimes.dynamic: 30` em `next.config.ts`) + React `19.3.0` + TypeScript (`strict: true`, alias `@/*` → `./src/*`).
- **Database (`supabase/migrations/`):** migrações `0001_init.sql` a `0031_midia_capa_video.sql`.
- **UI:** Tailwind CSS v4 (`@tailwindcss/turbopack`), `shadcn` (`style: "base-nova"`, `@base-ui/react`, tokens em `src/app/globals.css`), `lucide-react`, ícones em `src/components/icons/`, `recharts` e `sonner`.
- **Validação e integrações:** `zod` v4, `@anthropic-ai/sdk` (opcional, "Gerar com IA" via `ANTHROPIC_API_KEY`) e `@modelcontextprotocol/server` (servidor MCP em `src/app/api/mcp/route.ts`: leitura para toda chave, escrita só com o escopo `escrita`).
- **Testes e lint:** Vitest `5.1.1` com `@electric-sql/pglite` para testar migrações em memória (`vitest.config.mts`) e ESLint `9` (`eslint-config-next/core-web-vitals` + `eslint-config-next/typescript` em `eslint.config.mjs`).

## Estrutura do repositório

- `src/app/`: rotas App Router (`(app)/` autenticadas, `(auth)/` login e recuperação de senha, `api/`, `auth/confirm`, páginas legais/públicas).
- `src/proxy.ts`: proxy de sessão (Next 16) que renova cookies do Supabase e restringe acesso fora da lista explícita `PUBLIC`.
- `src/lib/`: regras de negócio e integrações:
  - `auth/`: `requireMember()`, `canView()`, `canAct()` (`Role = "dono" | "gestor" | "visualizador"`).
  - `bulk/`: expansão de lotes, fila, regras do wizard de criação de campanha (`criar-campanha`), idiomas multilíngues (`languages.ts`) e checagem do limite de anúncios por página antes de enfileirar (`ad-limit.ts`).
  - `page-pools.ts` (blacklist e pools de páginas) e `accounts.ts` (status Testada/Aquecida e campanhas de teste controladas).
  - `meta/`: cliente Graph API `v27.0` (`client.ts`), OAuth (`oauth.ts`), System User (`system-user.ts`), múltiplos apps por perfil (`connection-apps.ts`, `account-token.ts`), anúncios rejeitados (`rejected.ts`), regras automáticas (`ad-rules.ts`), limite de anúncios por página (`ads-volume.ts`), sincronização (`sync.ts`, `run-sync.ts`), persistência (`store.ts`), `signed-request.ts`, `errors.ts`.
  - `mcp/`: autenticação Bearer por SHA-256 em `api_keys`, ferramentas de leitura (`server.ts`, `data.ts`) e de escrita para chaves com escopo `escrita` (`write.ts`).
  - `proxy/` (`src/lib/proxy/`): parser multi-protocolo (`http`, `https`, `socks4`, `socks5`), dispatcher `undici`/`socks` com DNS remoto, proteção SSRF e modo anti-vazamento de IP (`block_ip_leak`).
  - `supabase/`: `server.ts` (cookie/sessão), `browser.ts` e `admin.ts` (`SUPABASE_SERVICE_ROLE_KEY`).
  - Utilitários críticos: `crypto.ts` (AES-256-GCM), `ssrf.ts` + `url-import.ts`, `csv.ts`, `env.ts`.
- `src/components/`: componentes compartilhados, `ui/`, `icons/` e `unavailable.tsx`.
- `worker/`: processador de fila (`index.ts` com `TOTAL=6`, `PER_ACCOUNT=2`, `MIN_GAP_MS=1000`), `process-item.ts`, `db.ts` e `simulated-meta.ts` (`META_SIMULADO=1`).
- `supabase/migrations/`: migrações `0001_init.sql` a `0031_midia_capa_video.sql`.
- `tests/`: suíte Vitest (`vitest.config.mts` define `include: ["tests/**/*.test.ts"]` e fornece variáveis fictícias para `env.ts`); os testes de migração ficam em `tests/migration-XXXX.test.ts`.
- `docs/`: `DEPLOY.md`, `conformidade-meta.md`, `criar-campanha-referencia.md`, `mapa-funcionalidades.md`.

## Comandos e ambiente

As variáveis de ambiente obrigatórias estão documentadas em `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `META_APP_ID`, `META_APP_SECRET`, `ENCRYPTION_KEY` em base64 de 32 bytes e `APP_URL`; `META_LOGIN_CONFIG_ID` e `ANTHROPIC_API_KEY` são opcionais).

- `npm run dev` — inicia o servidor de desenvolvimento Next.js.
- `npm run build` — executa `next build`. **Importante:** `src/lib/env.ts` valida `process.env` no carregamento de módulo; sem as variáveis obrigatórias definidas, o build falha na etapa de coleta de páginas.
- `npm start` — inicia a aplicação web em produção.
- `npm run worker` — inicia o worker (`tsx worker/index.ts`; tenta carregar `.env.local` e importa módulos dinamicamente após o carregamento do ambiente).
- `npm run build:worker` — empacota o worker com `esbuild` num arquivo único (`dist/worker.mjs`), usado pela imagem Docker.
- **Docker:** o `Dockerfile` gera uma imagem única (distroless, UID 65532) com o web (`output: "standalone"`, `CMD ["server.js"]`) e o worker (`worker.mjs`); é o build do Railway (`railway.json`). `compose.yaml` roda web + worker em servidor próprio (lê `.env`) e `compose.dev.yaml` roda `next dev`/`tsx watch` com `develop.watch` (lê `.env.local`). `NEXT_PUBLIC_*` entram como `ARG` no build; segredos só em tempo de execução.
- `npm test` — executa `vitest run` sobre `tests/**/*.test.ts`.
- `npm run typecheck` (`next typegen && tsc --noEmit`) — validação completa de tipos (`src/app/layout.tsx` usa `LayoutProps<"/">`, que depende dos tipos gerados em `.next/types/`).
- `npm run lint` — executa o ESLint no projeto.

## Convenções e invariantes do projeto

- **Idioma do código (regra obrigatória):** todo o **código é em inglês**: nomes de componentes, funções, tipos, constantes, variáveis, parâmetros, props, arquivos e pastas fora de `src/app/`, e também comentários, títulos de testes (`describe`/`it`) e logs voltados ao desenvolvedor. Só a **interface** fica em **pt-BR**: textos exibidos ao usuário (rótulos, mensagens, toasts, erros mostrados na tela) e as rotas (pastas de `src/app/`, que viram URLs). Não traduza contratos externos ou persistidos: nomes do banco (tabelas, colunas, RPCs como `worker_conta`), valores gravados (ex.: papéis `"dono" | "gestor" | "visualizador"`), chaves de `bulk_jobs.payload`, nomes e esquemas das ferramentas MCP, corpos JSON das rotas em `src/app/api/` e campos da Graph API.
- **Idioma da documentação e commits:** documentação (`docs/`, `*.md`) segue o **pt-BR**; commits usam prefixos Conventional Commits com descrição em português (ex.: `feat(app): ...`, `fix(fila): ...`, `refactor(conexoes): ...`, `chore: ...`).
- **Autorização e uso de `admin()`:** `admin()` (`src/lib/supabase/admin.ts`) usa `SUPABASE_SERVICE_ROLE_KEY` e ignora RLS. Antes de qualquer leitura ou escrita privilegiada em Server Actions ou Route Handlers, valide `requireMember()`, o papel (`dono` para gestão de contas/conexões/equipe; não-`visualizador` para escrita) e `canAct()`/`canView()` por conta.
- **Segurança nas integrações e proxies:**
  - Tokens da Meta e credenciais de proxy (`username_enc`, `password_enc`, `custom_proxy_*`) são armazenados cifrados com `encrypt`/`decrypt` (`src/lib/crypto.ts`). Nunca registre tokens ou senhas de proxy em logs, mensagens de erro (`MetaError` em `src/lib/meta/client.ts`) ou saída do worker.
  - Chamadas via proxy (`src/lib/proxy/`) devem validar o host de saída contra endereços privados (`isPublicAddress` em `src/lib/ssrf.ts`), usar DNS remoto no proxy e respeitar `block_ip_leak` sem fallback para conexão direta quando um proxy falhar ou estiver ausente no modo estrito.
  - Endpoints públicos de callback da Meta (`/api/meta/deauthorize`, `/api/meta/data-deletion`) devem validar `signed_request` com `parseSignedRequest`.
  - Importação de mídia por link (`src/lib/url-import.ts` + `src/lib/ssrf.ts`) aceita apenas `https:` na porta `443` e bloqueia endereços privados/reservados no `dns.lookup`.
  - Exportações CSV devem passar por `toCsv()` (`src/lib/csv.ts`) para manter separador `;`, BOM e proteção contra injeção de fórmulas (`=`, `+`, `-`, `@`, `\t`, `\r`).
- **Publicação na Meta (`worker/process-item.ts`):** campanhas, conjuntos e anúncios são criados como **`PAUSED` por padrão** (`ACTIVE` apenas quando explicitamente selecionado no payload). Preserve a proteção contra duplicação e o controle de concorrência/ritmo por conta (`worker/index.ts`, projetado para **1 instância** no Railway).
- **Múltiplos apps por perfil (`connection_apps`, migração `0025`):** cada conexão pode ter vários apps (App ID, segredo e token cifrados); só o `dono` gerencia. As chamadas usam o app ativo menos usado recentemente e, em erro `auth` ou `rate_limit`, o worker e as Server Actions passam para o próximo app ativo (`withAppFallback` em `src/lib/meta/connection-apps.ts`, `worker/process-item.ts`). Ao mexer nessa lógica, preserve o ritmo por conta e o recuo exponencial de `src/lib/meta/client.ts`.
- **Páginas (migração `0026`):** blacklist por página (dono/gestor) e pools de páginas com rodízio determinístico por anúncio ou por conjunto na criação em massa (`pickPoolPage`); páginas na blacklist, sem permissão para anunciar ou de outra conexão ficam fora do rodízio.
- **Slots por página (migração `0028`):** a coluna "Slots Disponíveis" usa o limite oficial de anúncios por página da Marketing API (`/act_{id}/ads_volume?show_breakdown_by_actor=true`, `src/lib/meta/ads-volume.ts`); só o `dono` sincroniza (`syncSlots`), o servidor grava pelo `admin()` e `authenticated` não altera essas colunas. Não há extensão de navegador nem pareamento.
- **Contas Testada/Aquecida (migração `0027`):** marcação manual com nota (`tested_at`, `warmed_at`), filtro na fila e campanhas de teste controladas (`[TESTE]` / `[AQUECIMENTO]`, objetivos Tráfego/Reconhecimento/Engajamento), sempre `PAUSED` e com `bulk_jobs.is_warmup_test = true`.
- **Índices e cache do worker (migração `0029`):** a RPC `worker_conta` devolve a conta do item e uma versão da conexão, dos apps e do proxy; `worker/db.ts` guarda conexão, proxy e apps em cache enquanto essa versão não muda (teto de 60 s) e invalida o cache quando um app falha. `fail_pending_by_connection` filtra pela conexão no SQL. Aplique a `0029` antes de publicar o worker.
- **MCP com escrita (migração `0030`):** `api_keys.scopes` vale `{leitura}` por padrão; só o `dono` cria chave com `escrita`, e o escopo não muda depois. As ferramentas `pausar_objeto`, `ativar_objeto` (exige `confirmar: true`) e `alterar_orcamento` só alteram objetos publicados pelo AdsForge (`bulk_items.fb_id`), conferem papel e `canAct()` e registram em `activity_log` com `origem: "mcp"`.
- **Capa de vídeo (migração `0031`):** `media.thumbnail_media_id` aponta para uma imagem da biblioteca (gatilho recusa vídeo; apagar a imagem zera a capa) e só dono/gestor define em `/midia`. Com capa, o worker (e também a prévia e "Corrigir e republicar") envia a imagem por `/adimages` (cache em `media_uploads`) e usa `video_data.image_hash` / `asset_feed_spec.videos[].thumbnail_hash`; sem capa, segue a miniatura `picture` da Meta.
- **Regras automáticas (`/configuracoes/automacao`):** regras oficiais da Meta em `/act_{id}/adrules_library` (CPA alto, gasto sem resultado, escalar orçamento com teto, notificar reprovados), criadas desativadas por padrão; escrita exige não-`visualizador` e `canAct()`. Não existe reenvio nem troca de criativo.
- **Segmentação v27:** não envie `targeting.exclusions` de interesses ou comportamentos (removidas pela Meta; `excluded_custom_audiences` continua valendo). Em vendas com segmentação por SO ou só dispositivo móvel, envie `targeting_automation.individual_setting.device: 0`; criativos levam `creative_features_spec.product_extensions` com `OPT_OUT`.
- **Anúncios rejeitados:** a correção é **manual** (o usuário edita texto, criativo e URL) e cria um anúncio novo `PAUSED` no mesmo conjunto (`fixAndRepublishAd`); não há reenvio automático.
- **Recursos marcados como indisponíveis:** itens puramente visuais herdados da referência (ex.: cobrança/planos, recursos de burla como *cloaking*, troca pós-aprovação ou auto-reaprovação) não devem ser implementados; use os componentes de `src/components/unavailable.tsx` e `src/app/(app)/configuracoes/unavailable.tsx`. Proxies cadastrados pelo próprio usuário (`HTTP`, `HTTPS`, `SOCKS4`, `SOCKS5`) são suportados em `/conexoes` com proteção anti-vazamento de IP. **Proteção Anti-Spy / Anti-Clone** para páginas de destino próprias (trava de domínio, redirecionamento de clones, detecção de scrapers preservando crawlers da Meta e parâmetro defensivo `af_p` em `url_tags`, sem *cloaking* nem ocultação da Meta Ad Library) é suportada em `/configuracoes/protecao` e vinculável em `/criar-campanha`.
