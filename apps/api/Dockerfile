# EduBell API (NestJS) — production image (Part 33, Decision D8: deployed
# to Azure Container Apps). Two stages: build the whole monorepo (workspace
# packages resolve via each other's compiled dist/, per CLAUDE.md's own
# convention — there is no shortcut that only builds apps/api in isolation),
# then `pnpm deploy` prunes that down to just this package's own runtime
# dependency closure for a small, self-contained final image.
FROM node:20-slim AS build

# python3/make/g++ are needed to build bcrypt's native binding if no
# prebuilt binary matches this exact base image; openssl is a Prisma
# engine runtime requirement on Debian.
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ openssl \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@9.12.0 --activate

WORKDIR /repo
COPY . .

RUN pnpm install --frozen-lockfile
# Generates the Prisma client used by `pnpm --filter api build`'s
# typecheck — every later `prisma generate` (after `pnpm deploy` below)
# regenerates it again for the pruned, final dependency tree.
RUN pnpm --filter @edubell/database prisma:generate
RUN pnpm --filter api... build
RUN pnpm --filter api deploy --prod /prod/api

FROM node:20-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /prod/api ./
# Regenerates the Prisma client against the pruned node_modules tree
# `pnpm deploy` just produced (its own fresh install has the schema and
# @prisma/client but not yet the schema-derived generated code).
# Run from inside @edubell/database's own directory, not the app root —
# prisma resolves @prisma/client relative to the current working
# directory, and pnpm's virtual-store layout only resolves that correctly
# from here (running with `--schema=<nested path>` from /app instead
# reproducibly fails to resolve @prisma/client at all in this pruned
# `pnpm deploy` tree, even though the package is genuinely present).
RUN cd node_modules/@edubell/database && ../../.bin/prisma generate

EXPOSE 3000
# Runs pending migrations before starting (Azure Container Apps' single
# revision-at-a-time rollout makes this safe — never two app versions
# racing to migrate the same database at once).
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy --schema=node_modules/@edubell/database/prisma/schema.prisma && node dist/main.js"]
