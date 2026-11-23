# syntax=docker/dockerfile:1
# Cargill Custom Apps API - Node.js 22 / Express / TypeScript
#   docker build -t cargill-custom-apps-api .
#   docker run --env-file .env -p 4000:4000 -v "$PWD/storage/attachments:/app/storage/attachments" cargill-custom-apps-api
#
# Hardening (container image scans):
#   - Base pinned to a patched Node 22 LTS on Alpine 3.24 (tag + digest). Bump both together.
#   - Runtime: apk upgrade, and the build fails unless zlib >= 1.4-r0 (CVE-2026-4738) and, when present,
#     brotli-libs >= 1.2.1-r0 (CVE-2026-111497). curl / libcurl are never installed (health check uses node fetch).
#   - npm, npx, corepack and yarn are removed from the runtime image (not needed to run dist/server.js).
#   - No invoice files are baked into the image: mount storage/attachments at run time (compose files do).
#   - Runs as the unprivileged "node" user.
#
# Microsoft Entra ID sign-in: the AZURE_AD_* defaults below keep it off. Set the real values at run time
# (--env-file .env / compose env_file / pipeline variables); they are IDs, not secrets - no client secret is used.

ARG NODE_IMAGE=node:22.23.5-alpine3.24@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a

# ---- build: compile TypeScript ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- deps: production dependencies only ----
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---- runtime ----
FROM ${NODE_IMAGE} AS runtime

RUN set -eux; \
    apk upgrade --no-cache; \
    apk add --no-cache 'zlib>=1.4-r0'; \
    if apk info -e brotli-libs >/dev/null 2>&1; then apk add --no-cache 'brotli-libs>=1.2.1-r0'; fi; \
    for p in curl libcurl; do if apk info -e "$p" >/dev/null 2>&1; then apk del --no-cache "$p"; fi; done; \
    for p in curl libcurl; do if apk info -e "$p" >/dev/null 2>&1; then echo "$p must not be installed" >&2; exit 1; fi; done; \
    rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg /root/.npm /tmp/*; \
    node --version

ENV NODE_ENV=production \
    PORT=4000 \
    STORAGE_DIR=storage/attachments \
    SESSION_IDLE_TIMEOUT_MINUTES=30 \
    AUTH_PASSWORD_LOGIN_ENABLED=true \
    AZURE_AD_ENABLED=false \
    AZURE_AD_TENANT_ID="" \
    AZURE_AD_CLIENT_ID="" \
    AZURE_AD_AUDIENCE="" \
    AZURE_AD_REQUIRED_SCOPE=access_as_user
WORKDIR /app

COPY --from=deps  --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
# Attachment storage (local provider): an empty, writable mount point - mount a volume / host folder here
RUN mkdir -p storage/attachments && chown -R node:node storage

USER node
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/server.js"]
