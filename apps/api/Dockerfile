# Production image for the Empire Walk API (Render, Railway, Fly or any Docker host).
# Build from the repository root:  docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
RUN npm ci --workspace @empire/shared --workspace @empire/api --include-workspace-root
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @empire/shared && npm run build -w @empire/api \
 && npm prune --omit=dev --workspace @empire/shared --workspace @empire/api --include-workspace-root

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/packages/shared packages/shared
COPY --from=build --chown=node:node /app/apps/api/package.json apps/api/
COPY --from=build --chown=node:node /app/apps/api/dist apps/api/dist
COPY --from=build --chown=node:node /app/apps/api/migrations apps/api/migrations
COPY --chown=node:node data data
RUN mkdir -p apps/api/uploads && chown node:node apps/api/uploads
USER node
WORKDIR /app/apps/api
EXPOSE 4000
# Every start: apply new migrations, load India's regions once, make sure reference data and the admin account exist.
CMD ["sh", "-c", "node dist/scripts/migrate.js && node dist/scripts/import-regions.js --bundled --if-empty && node dist/scripts/seed.js && exec node dist/index.js"]
