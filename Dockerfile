# syntax=docker/dockerfile:1
#
# Images de production (voir docs/deploiement.md) :
#   docker build --target api -t chimi-api .   → API NestJS (migrations appliquées au démarrage)
#   docker build --target web -t chimi-web .   → site construit + Caddy (HTTPS automatique, relais /api)

ARG NODE_IMAGE=node:24.21-bookworm-slim

# ─── 0. Base commune : OpenSSL est requis par le moteur de migration de Prisma ───
FROM ${NODE_IMAGE} AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# ─── 1. Construction : dépendances complètes, build du paquet partagé, de l'API et du site ───
FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ─── 2. Dépendances d'exécution de l'API uniquement (sans outils de développement) ───
FROM base AS api-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --no-audit --no-fund -w @chimi/api -w @chimi/shared \
  && mkdir -p apps/api/node_modules

# ─── 3. Image de l'API ───
FROM base AS api
ENV NODE_ENV=production \
  API_PORT=3000 \
  UPLOAD_DIR=/data/uploads
WORKDIR /app
COPY --from=api-deps /app/node_modules ./node_modules
COPY --from=api-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages/shared/package.json ./packages/shared/
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/apps/api/package.json /app/apps/api/prisma.config.ts ./apps/api/
COPY --from=build /app/apps/api/prisma/schema.prisma ./apps/api/prisma/
COPY --from=build /app/apps/api/prisma/migrations ./apps/api/prisma/migrations
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY docker/api/entrypoint.sh /usr/local/bin/chimi-api
RUN chmod 0755 /usr/local/bin/chimi-api \
  && mkdir -p /data/uploads && chown -R node:node /data
WORKDIR /app/apps/api
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.API_PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["chimi-api"]

# ─── 4. Image du site : fichiers statiques servis par Caddy, qui relaie /api vers l'API ───
FROM caddy:2.10-alpine AS web
COPY docker/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
