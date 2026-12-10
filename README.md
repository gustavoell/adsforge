<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/header/graph.svg?title=AdsForge&subtitle=Cria%C3%A7%C3%A3o+em+massa+e+gest%C3%A3o+de+campanhas+no+Meta+Ads&align=left&mode=dark" /><img alt="AdsForge" src="https://shieldcn.dev/header/graph.svg?title=AdsForge&subtitle=Cria%C3%A7%C3%A3o+em+massa+e+gest%C3%A3o+de+campanhas+no+Meta+Ads&align=left&mode=light" /></picture>
</p>

<p align="center"><b>Português (BR)</b> · <a href="README.en.md">English</a></p>

<p align="center">
  <img alt="Next.js" src="https://shieldcn.dev/badge/Framework-Next.js-000000.svg?logo=nextdotjs&variant=branded&size=sm" />
  <img alt="React" src="https://shieldcn.dev/badge/Library-React-61DAFB.svg?logo=react&variant=branded&size=sm" />
  <img alt="TypeScript" src="https://shieldcn.dev/badge/Language-TypeScript-3178C6.svg?logo=typescript&variant=branded&size=sm" />
  <img alt="Supabase" src="https://shieldcn.dev/badge/Database-Supabase-3FCF8E.svg?logo=supabase&variant=branded&size=sm" />
  <img alt="Tailwind CSS" src="https://shieldcn.dev/badge/Styling-Tailwind_CSS-06B6D4.svg?logo=tailwindcss&variant=branded&size=sm" />
  <img alt="Meta Marketing API" src="https://shieldcn.dev/badge/API-Meta_Marketing_API-0467DF.svg?logo=meta&variant=branded&size=sm" />
</p>

# 📖 Sobre

O AdsForge é uma ferramenta interna, em português (`pt-BR`), para criar campanhas em massa e gerenciá-las no Meta Ads (Graph API `v27.0`). Ela tem duas partes: uma aplicação web **Next.js** (App Router) e um **worker** de fila em segundo plano, as duas apoiadas no **Supabase** (PostgreSQL, Auth e Storage).

O assistente de criação expande um lote em campanhas, conjuntos e anúncios. Em seguida, o worker publica cada item na Meta, respeitando um ritmo por conta, sem duplicar o que já foi publicado e criando tudo como `PAUSED` por padrão. A ferramenta também cuida do resto do trabalho: conexões com vários apps por perfil, proxies próprios (HTTP, HTTPS, SOCKS4 e SOCKS5) com proteção contra vazamento de IP, blacklist e pools de páginas, limite de anúncios por página, contas testadas ou aquecidas, correção manual de anúncios rejeitados, regras automáticas oficiais da Meta e um servidor MCP para leitura e escrita controlada.

# 📋 Motivo

Criado como substituto de uma plataforma alternativa.

# 💻 Como iniciar

### Requisitos

- [Node.js](https://nodejs.org/en/download), com npm (compatível com Next.js 16 e React 19)
- Um projeto no [Supabase](https://supabase.com/dashboard) com todas as migrações de `supabase/migrations/` aplicadas na ordem
- Um aplicativo no [Meta for Developers](https://developers.facebook.com/apps/) com a Marketing API e o Login do Facebook

O passo a passo completo da infraestrutura (Auth e Storage, aplicativo da Meta e publicação no Railway, com web e worker) está em [docs/DEPLOY.md](docs/DEPLOY.md).

### Instalação

1. Clone o repositório:

   ```sh
   git clone https://github.com/gustavoell/adsforge.git
   ```

2. Entre no diretório do projeto:

   ```sh
   cd adsforge
   ```

3. Instale as dependências:

   ```sh
   npm install
   ```

4. Crie o `.env.local` a partir do [`.env.example`](.env.example) e preencha as variáveis (veja a tabela abaixo):

   ```sh
   cp .env.example .env.local
   ```

5. Aplique as migrações de `supabase/migrations/` (`0001_init.sql` a `0031_midia_capa_video.sql`) na ordem, como descreve o [docs/DEPLOY.md](docs/DEPLOY.md).

6. A aplicação web e o worker rodam em processos separados. Use um terminal para cada:

   ```sh
   npm run dev
   ```

   ```sh
   npm run worker
   ```

   > Com `META_SIMULADO=1` no worker, a publicação é simulada e nenhuma chamada real é feita à Meta.

### Scripts disponíveis

| Comando | Descrição |
|---|---|
| `npm run dev` | Inicia o servidor de desenvolvimento do Next.js (`next dev`) |
| `npm run build` | Gera o build de produção da aplicação web (`next build`) |
| `npm start` | Inicia a aplicação web em produção (`next start`) |
| `npm run worker` | Inicia o worker da fila em segundo plano (`tsx worker/index.ts`; tenta carregar o `.env.local` sozinho) |
| `npm run lint` | Roda o ESLint (`eslint`) |
| `npm test` | Roda os testes unitários e de migrações com o Vitest (`vitest run`) |
| `npm run typecheck` | Gera os tipos de rota do Next.js e confere a tipagem (`next typegen && tsc --noEmit`) |

# ⚙️ Variáveis de Ambiente

| Variável | Descrição | Padrão |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL do projeto no Supabase (Project Settings > API > Project URL) | — |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Chave pública `anon` do Supabase | — |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave `service_role` do Supabase. É um segredo de servidor: nunca exponha no navegador | — |
| `META_APP_ID` | ID do aplicativo no Meta for Developers | — |
| `META_APP_SECRET` | Chave secreta do aplicativo na Meta | — |
| `ENCRYPTION_KEY` | Chave AES-256 em base64, com 32 bytes. Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` | — |
| `APP_URL` | URL pública da aplicação (ex.: `http://localhost:3000` em desenvolvimento) | — |
| `META_LOGIN_CONFIG_ID` | Opcional. ID da configuração do Login do Facebook para Empresas; deixe vazio no Login do Facebook clássico | vazio |
| `ANTHROPIC_API_KEY` | Opcional. Chave da API da Anthropic para o "Gerar com IA" do assistente | vazio |

> O `src/lib/env.ts` valida as variáveis obrigatórias quando o módulo carrega. Sem elas, o `npm run build` falha.

# 📚 Documentação adicional

- [Guia de publicação e verificação manual (`docs/DEPLOY.md`)](docs/DEPLOY.md)
- [Conformidade com a Meta (`docs/conformidade-meta.md`)](docs/conformidade-meta.md)
- [Referência de criação de campanha (`docs/criar-campanha-referencia.md`)](docs/criar-campanha-referencia.md)
- [Mapa de funcionalidades (`docs/mapa-funcionalidades.md`)](docs/mapa-funcionalidades.md)

# 📄 Licença

Software proprietário de uso interno. Não há licença de uso ou distribuição.
