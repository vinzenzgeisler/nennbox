# syntax=docker/dockerfile:1.7
# NENNBOX Community: two small images from one build.
#   nennbox      API, worker, migrations and the first-start helper (Node, non-root)
#   nennbox-web  Caddy with the built web app (automatic HTTPS)
# Base images are pinned by digest (multi-arch index) so a rebuild cannot silently pick up
# a different image; Dependabot proposes updates (.github/dependabot.yml).

FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS build
WORKDIR /app
# Manifests first: the dependency layer is reused until a lockfile or manifest changes.
COPY package.json package-lock.json ./
COPY packages/adapter-local-storage/package.json packages/adapter-local-storage/
COPY packages/adapter-oidc/package.json packages/adapter-oidc/
COPY packages/adapter-postgres/package.json packages/adapter-postgres/
COPY packages/adapter-s3/package.json packages/adapter-s3/
COPY packages/adapter-smtp/package.json packages/adapter-smtp/
COPY packages/adapter-stripe/package.json packages/adapter-stripe/
COPY packages/api/package.json packages/api/
COPY packages/app/package.json packages/app/
COPY packages/artifacts/package.json packages/artifacts/
COPY packages/contracts/package.json packages/contracts/
COPY packages/core/package.json packages/core/
COPY packages/ui/package.json packages/ui/
COPY packages/worker/package.json packages/worker/
RUN npm ci
COPY tsconfig.base.json tsconfig.json ./
COPY scripts/check-self-hosted-fonts.mjs scripts/
COPY packages packages
RUN npm run build
# Keep only what runs: compiled output, migrations, fonts and production dependencies.
RUN mv packages/app/dist /web \
 && npm prune --omit=dev \
 && find packages -mindepth 2 -maxdepth 2 \( -name src -o -name e2e -o -name public \) -prune -exec rm -rf {} + \
 && find packages -path '*/dist/*' \( -name '*.test.*' -o -name '*.map' -o -name '*.tsbuildinfo' \) -delete \
 && rm -rf packages/app/dist packages/*/tsconfig*.json packages/*/*.config.ts

FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS app
ENV NODE_ENV=production
WORKDIR /app
RUN mkdir -p /data/secrets /data/uploads && chown -R node:node /data
COPY --from=build --chown=root:root /app/node_modules node_modules
COPY --from=build --chown=root:root /app/packages packages
COPY --chown=root:root package.json ./
COPY --chown=root:root deploy/entrypoint.sh deploy/nennbox-cli.mjs deploy/
RUN chmod 0755 deploy/entrypoint.sh
USER node
VOLUME /data
ENV HOST=0.0.0.0 PORT=3000 NENNBOX_DATA_DIR=/data
ENTRYPOINT ["/app/deploy/entrypoint.sh"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD ["node", "deploy/nennbox-cli.mjs", "healthcheck", "http"]
CMD ["node", "packages/api/dist/server.js"]

FROM caddy:2.11-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS web
COPY --from=build /web /srv/www
COPY deploy/Caddyfile /etc/caddy/Caddyfile

# High ports are not necessary: Docker permits unprivileged low-port binds.
RUN mkdir -p /data/caddy /config/caddy && chown -R 1000:1000 /data /config
USER 1000:1000
