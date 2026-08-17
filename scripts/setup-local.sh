#!/usr/bin/env bash
# One-shot local dev bootstrap. See README.md §22 for the manual steps this
# wraps.
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example — edit it if you have real provider credentials."
fi

echo "Installing dependencies..."
pnpm install

echo "Starting local Postgres + ClamAV..."
docker compose up -d

echo "Done. Next: pnpm prisma:migrate (once Part 2 schema lands), then pnpm dev."
