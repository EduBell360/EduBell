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
# @prisma/client but not yet the schema-derived generated code). Must run
# from inside @edubell/database's own directory — prisma's output-location
# resolution for `generate` walks up from the current working directory to
# find the nearest @prisma/client to write generated code into, and running
# it from /app with `--schema=<nested path>` instead reproducibly fails to
# resolve @prisma/client at all in this pruned `pnpm deploy` tree.
#
# `node_modules/@edubell/database` is a symlink into pnpm's `.pnpm` virtual
# store (`pnpm deploy`'s own doing) — `cd`ing into it moves the shell's
# *physical* cwd to wherever that symlink's target actually lives, which is
# several directory levels deeper than the two `../../` a naive relative
# path assumes. Use `@edubell/database`'s own local `.bin/prisma` instead
# (guaranteed to exist one level down from wherever `cd` physically lands,
# since it declares `prisma` as its own direct dependency) rather than
# counting `../` levels through a symlink whose physical depth isn't fixed.
RUN cd node_modules/@edubell/database && node_modules/.bin/prisma generate

EXPOSE 3000
# Runs pending migrations before starting (Azure Container Apps' single
# revision-at-a-time rollout makes this safe — never two app versions
# racing to migrate the same database at once).
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy --schema=node_modules/@edubell/database/prisma/schema.prisma && node dist/main.js"]
