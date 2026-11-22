# Bloco 1 - kit de UI + Conexões + conexão "App do Facebook"

## O que mudou
- Kit em `src/components/app/`: PageCard, KpiCard, FilterBar, DataTable, EmptyState, Modal (stepper vertical, foco inicial, Esc, trap de Tab, role=dialog, aria-labelledby, fade/slide 150-200 ms).
- Lógica pura em `src/lib/table.ts` (paginate, sortRows, loadVisible/saveVisible por id de tabela).
- Conexões (`src/app/(app)/conexoes`): `conexoes-view.tsx` (Cartões/Lista, atualizar, Conectar, Editar/Sincronizar/Reconectar/Remover), `conectar-modal.tsx` (2 passos; 3 tipos; App do Facebook com App ID, App Secret e token com olho), `page.tsx` (contas, páginas, permissões).
- Actions: `adicionarUsuarioSistema` agora devolve `{ok,error}` (erro inline), novas `adicionarApp` e `renomearConexao` (dono-only, logActivity).
- Backend app: `addAppConnection` em `src/lib/meta/oauth.ts` (/me com proof do segredo do app, troca por token longo, guarda cifrado). `src/lib/meta/app-secret.ts` (`appSecretOf`): kind app = segredo da conexão; demais = env (padrão do client).
- appSecret por conexão: sync (`sync.ts`, também lê `me/permissions` para perfil/app e grava em `connections.permissions`), `account-token.ts` (devolve `{token, appSecret,...}`), campanhas (actions/page), criar-campanha/actions, dashboard, worker (`worker/db.ts`, `process-item.ts`).
- Migration `supabase/migrations/0009_app_connections.sql`: kind 'app', `app_id`, `app_secret_enc` (sem grant de select para authenticated), `permissions text[]` (select liberado).
- `db-types.ts`: Connection.kind 'app', app_id/permissions; ConnectionSecret.app_secret_enc.

## Testes
- `tests/table.test.ts` (paginação, ordenação, persistência de colunas), `tests/app-connection.test.ts` (sync e addAppConnection com fetch falso: proof = HMAC com o segredo do app), caso no `tests/worker.test.ts` (conexão app envia o próprio segredo; perfil usa o padrão), caso em `tests/migration.test.ts` (authenticated não lê `app_secret_enc`; 0009 aplicada).
- `npx vitest run`: 23 arquivos, 229 testes passando. `npx tsc --noEmit`: limpo. `npm run build`: ok. eslint nos arquivos novos/alterados de src e worker: limpo (tests/ já tinha erros preexistentes de `any`).

## Pendências
- Aplicar `0009_app_connections.sql` no Supabase de produção ANTES do deploy (a página lê `app_id`/`permissions`).
- Não testado no navegador com sessão real (login exige Supabase); tela só validada por build/tipos.
- Token de usuário do sistema: permissões não são lidas (chip vazio).
