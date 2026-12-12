# syntax=docker/dockerfile:1

# One image for both services: `server.js` (web, default CMD) and `worker.mjs` (queue worker).
# Railway builds the last stage of this file; the worker service overrides the start command.

# Build and runtime must share the Node major (24) and Debian release (trixie/debian13).
FROM node:24.24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7 AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Full install: `next build` needs typescript, tailwind and esbuild. With output: "standalone" Next traces
# the server's runtime files itself, so there is no separate production-only install.
FROM base AS deps
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=bind,source=package.json,target=package.json \
    --mount=type=bind,source=package-lock.json,target=package-lock.json \
    npm ci --ignore-scripts --no-audit --no-fund

FROM deps AS build
# NEXT_PUBLIC_* are inlined into the bundles at build time (browser and proxy); both are public by design.
# Server secrets are read lazily at runtime (src/lib/env.ts), so the build never sees them.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
COPY . .
RUN --mount=type=cache,target=/app/.next/cache \
    npm run build && npm run build:worker && mkdir -p /out/next-cache

# Development: `next dev` with a shell and devDependencies (see compose.dev.yaml).
FROM deps AS dev
RUN chown node:node /app
COPY --chown=node:node . .
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "dev", "--hostname", "0.0.0.0"]

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe AS runtime
WORKDIR /app
# HOSTNAME: Docker sets it to the container id, and server.js would bind only to that address.
# The heap follows the container memory limit instead of V8's default (half of it, floor ~259 MB).
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    NODE_OPTIONS=--max-old-space-size-percentage=75
COPY --link --from=build /app/.next/standalone ./
COPY --link --from=build /app/.next/static ./.next/static
COPY --link --from=build /app/public ./public
COPY --link --from=build /app/dist/worker.mjs ./worker.mjs
# The only path the server writes to (image/fetch cache); everything else stays root-owned and read-only.
COPY --link --from=build --chown=65532:65532 /out/next-cache ./.next/cache
EXPOSE 3000
# No HEALTHCHECK: the same image runs the worker, which has no HTTP port. compose.yaml checks the web service.
CMD ["server.js"]
