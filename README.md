# AdsForge

Ferramenta interna em português (`pt-BR`) para criação em massa e gestão de campanhas no Meta Ads (Graph API `v27.0`), composta por uma aplicação web **Next.js** (App Router) e um **worker** de fila em segundo plano, apoiados pelo **Supabase** (PostgreSQL, Auth e Storage).

## Pré-requisitos

- **Node.js** (compatível com Next.js 16 / React 19) e **npm**
- Projeto configurado no **Supabase** com todas as migrations de `supabase/migrations/` aplicadas na ordem exata
- Aplicativo configurado na **Meta for Developers** (Marketing API e Login do Facebook)

Para o passo a passo completo de infraestrutura, configuração de Auth/Storage, aplicativo da Meta e publicação no Railway (web + worker), consulte [docs/DEPLOY.md](docs/DEPLOY.md).

## Configuração do ambiente

1. Instale as dependências:

```bash
npm install
```

2. Crie o arquivo `.env.local` a partir do modelo [`.env.example`](.env.example) e preencha as variáveis obrigatórias:
   - `NEXT_PUBLIC_SUPABASE_URL` — URL do projeto no Supabase
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — chave pública (`anon`) do Supabase
   - `SUPABASE_SERVICE_ROLE_KEY` — chave `service_role` do Supabase (segredo de servidor)
   - `META_APP_ID` — ID do aplicativo na Meta for Developers
   - `META_APP_SECRET` — chave secreta do aplicativo na Meta
   - `ENCRYPTION_KEY` — chave AES-256 em base64 de 32 bytes (gere com `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`)
   - `APP_URL` — URL pública da aplicação (ex.: `http://localhost:3000` em desenvolvimento)
   - Opcionais: `META_LOGIN_CONFIG_ID` (para Login do Facebook para Empresas) e `ANTHROPIC_API_KEY` (para o recurso "Gerar com IA")

3. Aplique todas as migrations da pasta `supabase/migrations/` (`0001_init.sql` até `0027_contas_testada_aquecida.sql`) conforme descrito em [docs/DEPLOY.md](docs/DEPLOY.md).

## Scripts disponíveis

| Comando | Descrição |
|---|---|
| `npm run dev` | Inicia o servidor de desenvolvimento Next.js (`next dev`) |
| `npm run build` | Gera o build de produção da aplicação web (`next build`) |
| `npm start` | Inicia a aplicação web em produção (`next start`) |
| `npm run worker` | Inicia o worker de processamento da fila em segundo plano (`tsx worker/index.ts`; tenta carregar `.env.local` automaticamente) |
| `npm run lint` | Executa a verificação de lint com ESLint (`eslint`) |
| `npm test` | Executa a suíte de testes unitários e de migrações com Vitest (`vitest run`) |
| `npm run typecheck` | Gera os tipos de rotas do Next.js e valida a tipagem TypeScript (`next typegen && tsc --noEmit`) |

> **Dica para desenvolvimento:** a aplicação web e o worker são dois processos separados. Em desenvolvimento, rode `npm run dev` em um terminal e `npm run worker` em outro (é possível usar `META_SIMULADO=1` no worker para simular a publicação sem chamadas reais à Meta).

## Documentação adicional

- [Guia de publicação e verificação manual (`docs/DEPLOY.md`)](docs/DEPLOY.md)
- [Conformidade com a Meta (`docs/conformidade-meta.md`)](docs/conformidade-meta.md)
- [Referência de criação de campanha (`docs/criar-campanha-referencia.md`)](docs/criar-campanha-referencia.md)
- [Mapa de funcionalidades (`docs/mapa-funcionalidades.md`)](docs/mapa-funcionalidades.md)
