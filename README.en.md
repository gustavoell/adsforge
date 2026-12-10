<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/header/graph.svg?title=AdsForge&subtitle=Bulk+creation+and+management+of+Meta+Ads+campaigns&align=left&mode=dark" /><img alt="AdsForge" src="https://shieldcn.dev/header/graph.svg?title=AdsForge&subtitle=Bulk+creation+and+management+of+Meta+Ads+campaigns&align=left&mode=light" /></picture>
</p>

<p align="center"><b>English</b> · <a href="README.md">Português (BR)</a></p>

<p align="center">
  <img alt="Next.js" src="https://shieldcn.dev/badge/Framework-Next.js-000000.svg?logo=nextdotjs&variant=branded&size=sm" />
  <img alt="React" src="https://shieldcn.dev/badge/Library-React-61DAFB.svg?logo=react&variant=branded&size=sm" />
  <img alt="TypeScript" src="https://shieldcn.dev/badge/Language-TypeScript-3178C6.svg?logo=typescript&variant=branded&size=sm" />
  <img alt="Supabase" src="https://shieldcn.dev/badge/Database-Supabase-3FCF8E.svg?logo=supabase&variant=branded&size=sm" />
  <img alt="Tailwind CSS" src="https://shieldcn.dev/badge/Styling-Tailwind_CSS-06B6D4.svg?logo=tailwindcss&variant=branded&size=sm" />
  <img alt="Meta Marketing API" src="https://shieldcn.dev/badge/API-Meta_Marketing_API-0467DF.svg?logo=meta&variant=branded&size=sm" />
</p>

# 📖 About

AdsForge is an internal tool for creating Meta Ads campaigns in bulk and managing them (Graph API `v27.0`). Its interface is in Portuguese (`pt-BR`). It has two parts: a **Next.js** web application (App Router) and a background queue **worker**, both backed by **Supabase** (PostgreSQL, Auth and Storage).

The creation wizard expands a batch into campaigns, ad sets and ads. The worker then publishes each item to Meta, keeping a per-account pace, never duplicating what was already published, and creating everything as `PAUSED` by default. The tool also covers the rest of the work: connections with several apps per profile, user-provided proxies (HTTP, HTTPS, SOCKS4 and SOCKS5) with IP leak protection, page blacklists and pools, the ad limit per page, tested and warmed accounts, manual fixing of rejected ads, Meta's official automated rules, and an MCP server for reading and controlled writing.

# 📋 Motivation

Created as a replacement for an alternative platform.

# 💻 Getting Started

### Requirements

- [Node.js](https://nodejs.org/en/download), with npm (compatible with Next.js 16 and React 19)
- A [Supabase](https://supabase.com/dashboard) project with every migration in `supabase/migrations/` applied in order
- An app on [Meta for Developers](https://developers.facebook.com/apps/) with the Marketing API and Facebook Login

The full infrastructure walkthrough (Auth and Storage, the Meta app, and deployment to Railway with web and worker) is in [docs/DEPLOY.md](docs/DEPLOY.md), written in Portuguese.

### Installation

1. Clone the repository:

   ```sh
   git clone https://github.com/gustavoell/adsforge.git
   ```

2. Enter the project directory:

   ```sh
   cd adsforge
   ```

3. Install the dependencies:

   ```sh
   npm install
   ```

4. Create `.env.local` from [`.env.example`](.env.example) and fill in the variables (see the table below):

   ```sh
   cp .env.example .env.local
   ```

5. Apply the migrations in `supabase/migrations/` (`0001_init.sql` to `0031_midia_capa_video.sql`) in order, as described in [docs/DEPLOY.md](docs/DEPLOY.md).

6. The web application and the worker run as separate processes. Use one terminal for each:

   ```sh
   npm run dev
   ```

   ```sh
   npm run worker
   ```

   > With `META_SIMULADO=1` on the worker, publishing is simulated and no real calls are made to Meta.

### Available scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts the Next.js development server (`next dev`) |
| `npm run build` | Builds the web application for production (`next build`) |
| `npm start` | Starts the web application in production (`next start`) |
| `npm run worker` | Starts the background queue worker (`tsx worker/index.ts`; tries to load `.env.local` on its own) |
| `npm run lint` | Runs ESLint (`eslint`) |
| `npm test` | Runs the unit and migration tests with Vitest (`vitest run`) |
| `npm run typecheck` | Generates the Next.js route types and checks typing (`next typegen && tsc --noEmit`) |

# ⚙️ Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (Project Settings > API > Project URL) | — |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public `anon` key | — |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key. It is a server secret: never expose it to the browser | — |
| `META_APP_ID` | App ID on Meta for Developers | — |
| `META_APP_SECRET` | Meta app secret | — |
| `ENCRYPTION_KEY` | Base64 AES-256 key, 32 bytes long. Generate it with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` | — |
| `APP_URL` | Public URL of the application (e.g. `http://localhost:3000` in development) | — |
| `META_LOGIN_CONFIG_ID` | Optional. Configuration ID for Facebook Login for Business; leave it empty for classic Facebook Login | empty |
| `ANTHROPIC_API_KEY` | Optional. Anthropic API key for the wizard's "Gerar com IA" (generate with AI) feature | empty |

> `src/lib/env.ts` validates the required variables when the module loads. Without them, `npm run build` fails.

# 📚 Additional documentation

These documents are written in Portuguese.

- [Deployment and manual verification guide (`docs/DEPLOY.md`)](docs/DEPLOY.md)
- [Meta compliance (`docs/conformidade-meta.md`)](docs/conformidade-meta.md)
- [Campaign creation reference (`docs/criar-campanha-referencia.md`)](docs/criar-campanha-referencia.md)
- [Feature map (`docs/mapa-funcionalidades.md`)](docs/mapa-funcionalidades.md)

# 📄 License

Proprietary software for internal use. No license is granted for use or distribution.
