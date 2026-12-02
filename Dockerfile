# syntax=docker/dockerfile:1.7
# One image runs web, API and worker behind one HTTPS origin (see scripts/start.mjs).
FROM node@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@12.16.1 --activate
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/shared/package.json packages/shared/
COPY packages/crypto/package.json packages/crypto/
COPY packages/qorechain/package.json packages/qorechain/
COPY packages/receipts/package.json packages/receipts/
COPY packages/client/package.json packages/client/
COPY packages/db/package.json packages/db/
COPY tools/provision-account/package.json tools/provision-account/
COPY tools/verify-receipt/package.json tools/verify-receipt/
COPY tests/live/package.json tests/live/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @unveil/web build

FROM node@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "scripts/start.mjs"]
