# AdsForge — Fase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sistema web interno para a equipe criar campanhas em massa na Meta em várias contas, com conexões por perfil do Facebook e por usuário do sistema, biblioteca de mídia, presets, fila, gerenciador de campanhas, dashboard e histórico.

**Architecture:** Next.js (App Router) para telas e rotas de servidor; Supabase para Postgres, Auth e Storage, com RLS. As telas só gravam lotes (`bulk_jobs` + `bulk_items`); um worker Node separado consome os itens e chama a Graph API. Tokens da Meta ficam criptografados (AES-256-GCM) e só servidor/worker os leem.

**Tech Stack:** Node 26, Next.js 15+, TypeScript strict, Tailwind + shadcn/ui, @supabase/supabase-js + @supabase/ssr, zod, vitest, lucide-react, recharts.

**Spec:** `docs/superpowers/specs/2026-11-22-adsforge-design.md`

## Global Constraints

- Interface 100% em português do Brasil; moeda e fuso de cada conta respeitados.
- Graph API `v27.0` (constante única `META_API_VERSION`).
- Toda campanha/conjunto/anúncio criado em massa nasce `PAUSED`, salvo `activateOnPublish: true` confirmado na tela.
- Token da Meta nunca vai para o navegador; guardado só criptografado (`ENCRYPTION_KEY` de 32 bytes em base64, fora do banco).
- Toda escrita na Meta grava `activity_log` (membro, ação, alvo, resultado, hora).
- Nomes de campanha/conjunto/anúncio: máx. 400 bytes UTF-8; acima disso, encurta e devolve aviso.
- Respeitar limites da Meta: ler `x-business-use-case-usage` / `x-ad-account-usage`; acima de 75% de uso ou erro de limite (códigos 4, 17, 32, 613, 80004), esperar e tentar de novo.
- Marca própria "AdsForge": logo, cores, ícones e textos próprios. Nada copiado da DirectAds (CSS, textos, imagens, código).
- Proibido implementar: proxies, "white creatives"/troca adiada de mídia, rodízio de páginas, aquecimento de conta, troca automática de criativo reprovado.
- Papéis: `dono` (tudo), `gestor` (age só nas contas liberadas), `visualizador` (só lê as contas liberadas).

## Review Focus

1. **Token vence no meio de um lote** → itens daquela conexão param com erro "Reconecte o perfil X", a conexão vira `expired`, os outros seguem; "tentar de novo" funciona depois de reconectar. (Task 9)
2. **Falha parcial** (campanha criada, conjunto falha) → nova tentativa recomeça do item que falhou, sem criar a campanha de novo; item `running` órfão (worker caiu) é conferido na Meta pelo nome antes de recriar. (Task 9)
3. **Orçamento em moedas diferentes** → o valor digitado (ex.: 50,00) vira unidades mínimas da moeda de cada conta (USD e BRL ×100; JPY, KRW etc. ×1). (Task 7)
4. **Nome com acento/emoji acima de 400 bytes** → encurtado sem quebrar caractere no meio, com aviso na prévia. (Task 6)
5. **Gestor tentando ver/agir em conta não liberada** (pela URL ou chamando a rota direto) → 404/403, e RLS bloqueia no banco. (Task 2)

---

## File Structure

```
adsforge/
  .env.example                       # variáveis (Task 1)
  supabase/migrations/0001_init.sql  # tabelas + RLS (Task 2)
  src/lib/env.ts                     # leitura validada do .env
  src/lib/supabase/{server,browser,admin}.ts
  src/lib/auth/permissions.ts        # papéis e checagem de conta
  src/lib/crypto.ts                  # encrypt/decrypt de token
  src/lib/meta/client.ts             # graph(): fetch + erros + limite
  src/lib/meta/oauth.ts              # login com Facebook
  src/lib/meta/sync.ts               # sincroniza BMs, contas, páginas, IG, pixels
  src/lib/meta/money.ts              # valor ↔ unidade mínima por moeda
  src/lib/naming.ts                  # template de nomes + limite 400 bytes
  src/lib/drive.ts                   # link do Drive → URL de download
  src/lib/bulk/schema.ts             # BulkConfig (zod)
  src/lib/bulk/expand.ts             # config → itens (campanha/conjunto/anúncio)
  src/lib/activity.ts                # logActivity()
  src/app/(auth)/login/page.tsx
  src/app/(app)/layout.tsx           # menu lateral + topo
  src/app/(app)/{dashboard,conexoes,contas,campanhas,paginas,fila,biblioteca,presets,configuracoes,historico}/page.tsx
  src/app/(app)/criar-campanha/page.tsx + steps/*.tsx
  src/app/api/meta/oauth/callback/route.ts
  worker/index.ts                    # loop do worker
  worker/process-item.ts             # cria 1 item na Meta
  tests/*.test.ts
```

---

### Task 1: Projeto base

**Files:** Create: projeto Next.js em `C:\Users\gugao\projetos\adsforge`, `.env.example`, `src/lib/env.ts`, `vitest.config.ts`, `tests/env.test.ts`

**Interfaces:**
- Produces: `env` (objeto validado por zod) com `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `META_APP_ID`, `META_APP_SECRET`, `ENCRYPTION_KEY`, `APP_URL`; scripts `npm test`, `npm run dev`, `npm run worker`.

- [ ] **Step 1:** `git init`; `npx create-next-app@latest . --ts --tailwind --app --src-dir --eslint --use-npm --no-turbopack` (manter `docs/`); `npx shadcn@latest init`; instalar `@supabase/supabase-js @supabase/ssr zod lucide-react recharts` e dev `vitest tsx`.
- [ ] **Step 2: teste** `tests/env.test.ts`: `parseEnv({...válido})` devolve objeto; `parseEnv` sem `ENCRYPTION_KEY` lança erro citando `ENCRYPTION_KEY`; `ENCRYPTION_KEY` que não decodifica para 32 bytes lança erro.
- [ ] **Step 3:** rodar `npm test` → FAIL.
- [ ] **Step 4:** implementar `parseEnv(raw: Record<string,string|undefined>)` e `export const env = parseEnv(process.env)` em `src/lib/env.ts`. `.env.example` com as 7 chaves vazias e comentário em pt-BR de onde tirar cada uma.
- [ ] **Step 5:** `npm test` → PASS; `npm run build` → sem erro.
- [ ] **Step 6:** commit `chore: projeto base AdsForge`.

### Task 2: Banco, RLS e permissões

**Files:** Create: `supabase/migrations/0001_init.sql`, `src/lib/auth/permissions.ts`, `src/lib/supabase/{server,browser,admin}.ts`, `tests/permissions.test.ts`

**Interfaces:**
- Produces tabelas: `members(user_id uuid pk → auth.users, name, role text check in ('dono','gestor','visualizador'))`; `connections(id, kind check in ('profile','system_user'), name, fb_user_id, fb_business_id, token_enc text, token_expires_at, status check in ('ok','expired','error'), last_error, last_sync_at, created_by)`; `businesses(id, connection_id, fb_business_id, name)`; `ad_accounts(id, connection_id, fb_account_id unique, name, nickname, currency, timezone, status, amount_spent, balance, payment_state, ownership check in ('propria','cliente','indefinida'), archived bool, last_sync_at)`; `member_accounts(user_id, ad_account_id, pk(user_id, ad_account_id))`; `pages(id, connection_id, fb_page_id, name, picture_url, ig_account_id, ig_username, can_advertise bool)`; `pixels(id, ad_account_id, fb_pixel_id, name)`; `media_folders(id, parent_id, name)`; `media(id, folder_id, name, kind check in ('image','video'), storage_path, size_bytes, width, height, status check in ('processing','ready','error'), error)`; `media_uploads(media_id, ad_account_id, fb_hash, fb_video_id, pk(media_id, ad_account_id))`; `presets(id, kind check in ('campaign','naming','text','targeting'), name, data jsonb, created_by)`; `bulk_jobs(id, name, config jsonb, status check in ('draft','queued','running','done','partial','failed','canceled'), total int, done int, failed int, created_by, created_at)`; `bulk_items(id, job_id, ad_account_id, level check in ('campaign','adset','ad'), parent_id → bulk_items, seq int, name, payload jsonb, status check in ('pending','running','done','failed','canceled'), fb_id, error, attempts int default 0, next_attempt_at)`; `activity_log(id, user_id, action, target_type, target_id, result check in ('ok','erro'), detail jsonb, created_at)`.
- RLS: função SQL `can_see_account(acc uuid)` = dono OU existe `member_accounts`; leitura de `ad_accounts`, `pixels`, `bulk_items` filtrada por ela; escrita em `connections` e `members` só dono; `token_enc` nunca selecionável pelo papel `authenticated` (coluna fora de grants ou view sem ela).
- Produces TS: `type Role = 'dono'|'gestor'|'visualizador'`; `canAct(role: Role, accountId: string, allowed: Set<string>): boolean`; `canView(...)` igual; `requireMember(): Promise<{userId, role, allowedAccountIds: Set<string>}>` (server) que redireciona para `/login` sem sessão.

- [ ] **Step 1: teste** `tests/permissions.test.ts`: dono age em qualquer conta; gestor age só em conta do `allowed`; visualizador `canView` true na liberada e `canAct` false sempre; conta fora do `allowed` → ambos false para gestor/visualizador.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** escrever a migration; aplicar com `npx supabase db push` (ou colar no SQL editor) e conferir com uma consulta como gestor sem conta liberada → 0 linhas de `ad_accounts`.
- [ ] **Step 6:** commit `feat: banco, RLS e permissões`.

### Task 3: Login, convite e casca do app

**Files:** Create: `src/app/(auth)/login/page.tsx`, `src/middleware.ts`, `src/app/(app)/layout.tsx`, `src/components/sidebar.tsx`, `src/app/(app)/configuracoes/page.tsx` (aba Equipe), `src/lib/activity.ts`

**Interfaces:**
- Consumes: `requireMember()`, tabelas `members`, `member_accounts`.
- Produces: `logActivity(input: {action: string; targetType: string; targetId?: string; result: 'ok'|'erro'; detail?: unknown}): Promise<void>`; menu lateral com, nesta ordem: botão **Criar campanha**, Dashboard, Conexões, Contas de anúncio, Campanhas, Páginas, Fila, Biblioteca de mídia, Presets, Histórico, Configurações. Itens das fases 2/3 não aparecem.

- [ ] **Step 1:** login e-mail/senha (Supabase Auth); "esqueci a senha"; middleware manda para `/login` sem sessão.
- [ ] **Step 2:** Configurações → Equipe (só dono): convidar por e-mail (`auth.admin.inviteUserByEmail`) com papel; mudar papel; remover; liberar contas por membro (caixas de seleção por conta). Cada ação chama `logActivity`.
- [ ] **Step 3:** primeiro usuário criado vira `dono` automaticamente (trigger SQL ou checagem "não há membros").
- [ ] **Step 4:** layout: menu lateral recolhível, topo com nome do membro, tema claro/escuro, marca AdsForge.
- [ ] **Step 5:** verificação manual: entrar como dono, convidar gestor, gestor não vê item Configurações → Equipe e recebe 403 na rota.
- [ ] **Step 6:** commit `feat: login, equipe e casca`.

### Task 4: Criptografia e cliente da Meta

**Files:** Create: `src/lib/crypto.ts`, `src/lib/meta/client.ts`, `tests/crypto.test.ts`, `tests/meta-client.test.ts`

**Interfaces:**
- Produces: `encrypt(plain: string): string` / `decrypt(box: string): string` (AES-256-GCM, formato `iv.tag.data` em base64); `class MetaError extends Error { code: number; subcode?: number; userMessage: string; kind: 'auth'|'rate_limit'|'permission'|'invalid'|'temporary'|'unknown' }`; `graph<T>(token: string, path: string, opts?: {method?: 'GET'|'POST'|'DELETE'; params?: Record<string, unknown>; fetchImpl?: typeof fetch; sleep?: (ms:number)=>Promise<void>}): Promise<T>`; `graphPaged<T>(token, path, params): Promise<T[]>` (segue `paging.next`).

- [ ] **Step 1: testes crypto:** `decrypt(encrypt('abc'))==='abc'`; duas cifragens do mesmo texto diferem; texto adulterado → erro.
- [ ] **Step 2: testes client** (com `fetchImpl` falso): erro 190 → `kind 'auth'`; códigos 4/17/32/613/80004 → espera (sleep chamado) e repete até 3 vezes, depois `kind 'rate_limit'`; cabeçalho `x-business-use-case-usage` com `call_count` 80 → sleep antes da próxima chamada; `error_user_msg` vira `userMessage`; POST manda parâmetros como form e `access_token`; nunca coloca token na mensagem de erro.
- [ ] **Step 3:** FAIL. **Step 4:** implementar (`META_API_VERSION = 'v27.0'`). **Step 5:** PASS.
- [ ] **Step 6:** commit `feat: cliente Graph API e criptografia`.

### Task 5: Conexões (perfil + usuário do sistema) e sincronização

**Files:** Create: `src/lib/meta/oauth.ts`, `src/lib/meta/sync.ts`, `src/app/api/meta/oauth/callback/route.ts`, `src/app/(app)/conexoes/page.tsx`, `src/app/(app)/conexoes/actions.ts`, `tests/sync.test.ts`, `tests/oauth.test.ts`

**Interfaces:**
- Consumes: `graph`, `graphPaged`, `encrypt`, `logActivity`.
- Produces: `buildLoginUrl(state: string): string` (escopos `ads_management,ads_read,business_management,pages_show_list,pages_read_engagement,pages_manage_ads,instagram_basic`); `exchangeCode(code: string): Promise<{token: string; expiresAt: Date | null}>` (código → token curto → `fb_exchange_token` longo); `addSystemUser(token: string, businessId: string): Promise<Connection>` (confere `GET /me` e `GET /{businessId}?fields=name` antes de salvar); `syncConnection(connectionId: string): Promise<{accounts: number; pages: number; pixels: number}>`.
- `syncConnection` lê: perfil → `me/businesses`, `me/adaccounts`, `{bm}/owned_ad_accounts` + `client_ad_accounts`, `me/accounts` (páginas, com `instagram_business_account`), `{act}/adspixels`; usuário do sistema → os mesmos a partir da BM. Campos de conta: `name,currency,timezone_name,account_status,amount_spent,balance,funding_source_details`. Upsert por id da Meta; conta que sumiu fica com `status 'sumiu'` (não apaga).

- [ ] **Step 1: testes** (cliente falso): sync de perfil com 2 BMs e 1 conta pessoal grava 3 contas sem duplicar conta que aparece em duas listas; erro `auth` marca conexão `expired` com `last_error` legível; `addSystemUser` com BM que o token não enxerga recusa sem salvar; `exchangeCode` faz as duas trocas na ordem; `state` diferente do cookie → callback recusa.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** tela Conexões: dois botões ("Conectar perfil do Facebook", "Adicionar usuário do sistema"), lista com tipo, nome, saúde (ok/vencida/erro), nº de contas, última sincronização, ações Sincronizar / Reconectar / Remover (remover pede confirmação e não apaga histórico).
- [ ] **Step 6:** commit `feat: conexões por perfil e usuário do sistema`.

### Task 6: Contas, páginas, nomes e presets

**Files:** Create: `src/app/(app)/contas/page.tsx`, `src/app/(app)/paginas/page.tsx`, `src/lib/naming.ts`, `src/app/(app)/presets/page.tsx`, `tests/naming.test.ts`

**Interfaces:**
- Produces: `renderName(template: string, vars: NameVars): {name: string; truncated: boolean}` com `NameVars = {conta: string; data: Date; n: number; campanha_n: number; conjunto_n: number; anuncio_n: number; criativo: string; objetivo: string; pais: string}`; `{data}` no formato `DD/MM`; variável desconhecida fica como está e é listada em `unknownVars(template): string[]`.
- Presets: `kind 'naming'` → `{campaign: string; adset: string; ad: string}`; `'text'` → `{primaryTexts: string[]; headlines: string[]; descriptions: string[]; url: string; displayLink?: string; cta: string}`; `'targeting'` → o bloco `targeting` da Meta; `'campaign'` → um `BulkConfig` parcial (Task 7).

- [ ] **Step 1: testes naming:** `'{conta} | {data} | C{campanha_n}'` → `'Loja 1 | 22/11 | C3'`; nome de 450 bytes com `é` e emoji → ≤ 400 bytes, termina em caractere inteiro, `truncated: true`; `unknownVars('{xyz} {n}')` → `['xyz']`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar (cortar por `Buffer.byteLength`, recuando até fronteira de code point). **Step 4:** PASS.
- [ ] **Step 5:** tela Contas: tabela (nome/apelido, BM, conexão, status, moeda, gasto, saldo, pagamento), filtros (ativas/arquivadas, própria/cliente), editar apelido, arquivar, marcar própria/cliente; gestor só vê as liberadas. Tela Páginas: página, Instagram ligado, pode anunciar, conexão. Tela Presets: abas Nomes / Textos / Segmentação / Campanha, criar/editar/excluir, prévia do nome ao vivo.
- [ ] **Step 6:** commit `feat: contas, páginas, nomes e presets`.

### Task 7: Configuração do lote e expansão

**Files:** Create: `src/lib/bulk/schema.ts`, `src/lib/bulk/expand.ts`, `src/lib/meta/money.ts`, `tests/expand.test.ts`, `tests/money.test.ts`

**Interfaces:**
- Produces `BulkConfig` (zod): `{accounts: {adAccountId: string; pageId: string; instagramId?: string; pixelId?: string; url?: string; nameOverride?: string; customAudienceIds?: string[]}[]` (1–100); `objective: 'OUTCOME_SALES'|'OUTCOME_TRAFFIC'|'OUTCOME_AWARENESS'|'OUTCOME_LEADS'`; `conversionEvent?: string`; `budget: {mode: 'CBO'|'ABO'; amount: number; type: 'daily'|'lifetime'}`; `bidStrategy: 'LOWEST_COST_WITHOUT_CAP'|'COST_CAP'|'LOWEST_COST_WITH_BID_CAP'|'LOWEST_COST_WITH_MIN_ROAS'`; `bidAmount?: number`; `roasGoal?: number`; `creativeLevel: 'CAMPAIGN'|'ADSET'|'AD'|'GROUPS'`; `creatives: string[]` (media ids); `groups?: string[][]`; `campaignCount: number`; `campaignsPerCreative: number`; `adSetsPerCampaign: number`; `adsPerCreative: number`; `texts: TextPreset`; `targeting: object`; `naming: NamingPreset`; `schedule?: {start?: string; end?: string}`; `activateOnPublish: boolean}`. Regras: `COST_CAP`/`BID_CAP` exigem `bidAmount`; `MIN_ROAS` exige `roasGoal`; `GROUPS` exige `groups` cobrindo cada criativo exatamente uma vez; `lifetime` exige `schedule.end`.
- Produces `expand(config: BulkConfig, ctx: {accountNames: Record<string,string>; creativeNames: Record<string,string>; now: Date}): {items: PlannedItem[]; totals: {campaigns: number; adsets: number; ads: number; budgetPerAccount: number}; warnings: string[]}` com `PlannedItem = {key: string; parentKey?: string; level: 'campaign'|'adset'|'ad'; adAccountId: string; name: string; creativeId?: string; payload: Record<string, unknown>}`.
- Multiplicação (por conta):
  - `CAMPAIGN`: criativos × `campaignsPerCreative` campanhas; cada uma com `adSetsPerCampaign` conjuntos; cada conjunto com `adsPerCreative` anúncios do seu criativo.
  - `ADSET`: `campaignCount` campanhas; cada uma com um conjunto por criativo × `adSetsPerCampaign`; cada conjunto com `adsPerCreative` anúncios.
  - `AD`: `campaignCount` campanhas × `adSetsPerCampaign` conjuntos; cada conjunto com todos os criativos × `adsPerCreative`.
  - `GROUPS`: `campaignCount` campanhas; conjunto *i* usa `groups[i % groups.length]`; conjuntos por campanha = `groups.length × adSetsPerCampaign`.
- Produces `toMinorUnits(amount: number, currency: string): number` (×1 para `JPY,KRW,CLP,COP,ISK,TWD,HUF,VND,IDR,PYG`; ×100 para as demais; arredonda) e `fromMinorUnits`.

- [ ] **Step 1: testes expand:** 2 contas, `CAMPAIGN`, 3 criativos, `campaignsPerCreative 2`, `adSetsPerCampaign 1`, `adsPerCreative 1` → 12 campanhas, 12 conjuntos, 12 anúncios; 1 conta, `AD`, 3 criativos, `campaignCount 1`, `adSetsPerCampaign 2`, `adsPerCreative 1` → 1/2/6; `ADSET` 3 criativos `campaignCount 2` → 2/6/6; `GROUPS` [[a,b],[c,d,e]] `campaignCount 1` → 1/2/5; CBO põe orçamento só no payload da campanha, ABO só no conjunto; todo payload tem `status: 'PAUSED'` quando `activateOnPublish` é false; nome truncado vira item em `warnings`; `parentKey` de todo anúncio aponta para um conjunto existente.
- [ ] **Step 2: testes money:** `toMinorUnits(50, 'BRL') === 5000`; `toMinorUnits(50.5, 'USD') === 5050`; `toMinorUnits(500, 'JPY') === 500`.
- [ ] **Step 3:** FAIL. **Step 4:** implementar. **Step 5:** PASS.
- [ ] **Step 6:** commit `feat: configuração e expansão do lote`.

### Task 8: Biblioteca de mídia

**Files:** Create: `src/app/(app)/biblioteca/page.tsx`, `src/app/(app)/biblioteca/actions.ts`, `src/lib/drive.ts`, `tests/drive.test.ts`

**Interfaces:**
- Produces: `driveDownloadUrl(shareUrl: string): string | null` (aceita `drive.google.com/file/d/<id>/view…` e `…open?id=<id>`; devolve `https://drive.google.com/uc?export=download&id=<id>`; outro formato → `null`); `importFromUrl(url: string, folderId: string | null): Promise<Media>` (baixa no servidor, limite 4 GB vídeo / 30 MB imagem, confere `content-type`, salva no Storage bucket `media`).

- [ ] **Step 1: testes drive:** os dois formatos de link viram a URL de download; link de pasta (`/drive/folders/`) → `null`; texto qualquer → `null`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** tela: pastas (criar, renomear, mover, excluir vazia), upload múltiplo direto para o Storage (URL assinada), importar por link (Drive ou URL), grade com miniatura, busca por nome, filtro imagem/vídeo, paginação, mover em lote, excluir (pede confirmação). Imagem/vídeo lê largura/altura/duração no navegador antes de subir.
- [ ] **Step 6:** commit `feat: biblioteca de mídia`.

### Task 9: Worker da fila

**Files:** Create: `worker/index.ts`, `worker/process-item.ts`, `tests/worker.test.ts`

**Interfaces:**
- Consumes: `graph`, `decrypt`, `toMinorUnits`, tabelas `bulk_jobs`, `bulk_items`, `media_uploads`, `connections`, `logActivity`.
- Produces: `claimNext(db): Promise<BulkItem | null>` (pega 1 item `pending` com `next_attempt_at <= now()` cujo pai está `done`, via `update … where id = (select … for update skip locked) returning *`); `processItem(item, deps: {graph; db; now}): Promise<void>`; `npm run worker` roda o loop (1 s de espera quando vazio; no máximo 2 itens em paralelo por conta, 6 no total).
- `processItem`: campanha → `POST act_X/campaigns` (`name, objective, status, special_ad_categories: []`, orçamento se CBO, `bid_strategy` se CBO); conjunto → `POST act_X/adsets` (`campaign_id` do pai, `targeting`, `optimization_goal`, `billing_event: IMPRESSIONS`, `promoted_object` com pixel+evento para vendas/cadastros, orçamento se ABO, `start_time/end_time`); anúncio → garante mídia na conta (`act_X/adimages` com bytes ou `act_X/advideos` com `file_url` assinada, reaproveitando `media_uploads`), cria `adcreative` (`object_story_spec` com página/Instagram; com mais de um texto usa `asset_feed_spec`), depois `act_X/ads` com `creative_id`, `status`. Grava `fb_id` logo após a resposta. Ao fim de cada item recalcula `done/failed/status` do job.
- Erros: `rate_limit`/`temporary` → `pending`, `attempts+1`, `next_attempt_at` = 30 s × 2^attempts (máx. 5 tentativas); `auth` → item `failed` com "Reconecte a conexão X", conexão `expired`, e todos os itens `pending` da mesma conexão ficam `failed` com a mesma mensagem; `invalid`/`permission` → `failed` com `userMessage`; filhos de item `failed` ficam `failed` com "Item pai falhou".
- Item `running` há mais de 10 min sem `fb_id` (worker caiu): antes de recriar, procura na conta um objeto do mesmo nível com o mesmo nome criado depois de `job.created_at`; achou → usa o id e marca `done`.

- [ ] **Step 1: testes** (graph e db falsos): campanha → conjunto → anúncio na ordem, `fb_id` do pai usado no filho; retry de `rate_limit` agenda `next_attempt_at` e não marca `failed`; `auth` derruba os pendentes da mesma conexão e deixa os de outra conexão intactos; item com `fb_id` preenchido não chama a Meta de novo; item `running` órfão com objeto homônimo na Meta é adotado sem POST; mídia já em `media_uploads` não é reenviada; job termina `partial` quando há `done` e `failed`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** commit `feat: worker da fila`.

### Task 10: Criador de campanha (4 passos)

**Files:** Create: `src/app/(app)/criar-campanha/page.tsx`, `steps/{criativos,campanha,conjuntos,anuncios}.tsx`, `src/app/(app)/criar-campanha/actions.ts`

**Interfaces:**
- Consumes: `BulkConfig`, `expand`, presets, `media`, `ad_accounts`, `pages`, `pixels`.
- Produces: `saveDraft(config: Partial<BulkConfig>, jobId?: string): Promise<string>`; `previewJob(config): Promise<ReturnType<typeof expand>>`; `publishJob(jobId: string, confirm: {activateOnPublish: boolean}): Promise<void>` (revalida com zod, confere `canAct` em toda conta, grava `bulk_items` a partir de `expand`, job `queued`, `logActivity`).

- [ ] **Step 1:** Passo **Criativos**: escolher da biblioteca (com upload/Drive ali mesmo), ordem, grupos opcionais.
- [ ] **Step 2:** Passo **Campanha**: contas (multi, até 100, só as que o membro pode agir), objetivo, orçamento CBO/ABO, valor, diário/total, lance e meta, nível do criativo e quantidades, preset de nomes, aplicar preset de campanha.
- [ ] **Step 3:** Passo **Conjuntos**: segmentação (país/região/cidade via `search?type=adgeolocation`, idade, gênero, interesses via `search?type=adinterest`, públicos da conta, Advantage+ público, posicionamentos), pixel/evento por conta, página/Instagram por conta, agenda.
- [ ] **Step 4:** Passo **Anúncios**: textos (várias opções), URL por conta, CTA, link exibido; prévia com totais, orçamento somado por conta na moeda dela, lista de nomes, avisos; botão **Publicar** com caixa "Ativar ao publicar" desmarcada por padrão e confirmação.
- [ ] **Step 5:** "Salvar rascunho" em todos os passos; reabrir rascunho pela Fila.
- [ ] **Step 6:** verificação manual com conta de teste: lote 1 conta × 2 criativos × nível AD → 1 campanha, 1 conjunto, 2 anúncios pausados na Meta.
- [ ] **Step 7:** commit `feat: criador de campanha em 4 passos`.

### Task 11: Fila, Campanhas, Dashboard e Histórico

**Files:** Create: `src/app/(app)/fila/page.tsx`, `src/app/(app)/campanhas/page.tsx`, `src/app/(app)/campanhas/actions.ts`, `src/app/(app)/dashboard/page.tsx`, `src/app/(app)/historico/page.tsx`

**Interfaces:**
- Consumes: tudo acima.
- Produces: `setStatus(level, fbId, status: 'ACTIVE'|'PAUSED')`, `setBudget(level, fbId, amount)`, `duplicateCampaign(fbId)` (Graph `/{id}/copies`, `deep_copy`, `status_option: PAUSED`), `deleteObject(level, fbId)` — todos conferem `canAct` e chamam `logActivity`.

- [ ] **Step 1:** **Fila**: lotes com status, barra de progresso (atualiza a cada 3 s), abrir lote → itens com erro legível, "Tentar de novo os que falharam", "Cancelar" (pendentes viram `canceled`), rascunhos.
- [ ] **Step 2:** **Campanhas**: abas Campanhas/Conjuntos/Anúncios de várias contas (filtro por conta), período (hoje, ontem, 7, 14, 30 dias, este mês), colunas gasto/resultados/custo por resultado/impressões/CTR (`/insights` com `level`), chave ligar/pausar, lápis de orçamento, duplicar, excluir (confirmação), anúncios reprovados com motivo (`effective_status DISAPPROVED` + `ad_review_feedback`).
- [ ] **Step 3:** **Dashboard**: cartões contas ativas / total, campanhas e anúncios criados (7/30/90 dias, de `bulk_items`), taxa de aprovação (anúncios criados pelo AdsForge não reprovados), alertas (conexão vencida, conta sem pagamento ou desativada), atividade recente; gráfico de criados por dia.
- [ ] **Step 4:** **Histórico**: `activity_log` com busca e filtro por tipo e membro.
- [ ] **Step 5:** verificação manual: pausar/ativar e mudar orçamento de uma campanha de teste refletem no Gerenciador da Meta.
- [ ] **Step 6:** commit `feat: fila, campanhas, dashboard e histórico`.

### Task 12: Publicar online

**Files:** Create: `docs/DEPLOY.md`, `railway.json` (ou `Procfile`)

- [ ] **Step 1:** `docs/DEPLOY.md` em pt-BR, passo a passo: criar projeto Supabase, aplicar migration, criar bucket `media` privado, criar app na Meta (Facebook Login + Marketing API, URL de callback `APP_URL/api/meta/oauth/callback`, adicionar perfis como testadores), gerar `ENCRYPTION_KEY`, subir web e worker no Railway com as variáveis.
- [ ] **Step 2:** `npm run build` e `npm test` → tudo verde.
- [ ] **Step 3:** commit `docs: guia de publicação`.
