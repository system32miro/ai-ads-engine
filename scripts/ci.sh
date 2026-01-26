#!/usr/bin/env bash
set -euo pipefail

# Container-only CI/local validation.
# Runs installs/build/lint/typecheck + smoke tests.

./scripts/dc.sh up -d postgres redis
./scripts/dc.sh run --rm dev-init >/dev/null

./scripts/dc.sh run --rm dev bash -lc '
  set -euo pipefail

  corepack prepare pnpm@10.19.0 --activate

  # Ensure a working env for container networking.
  if [ ! -f .env ]; then
    cp .env.example .env
  fi

  # Override host-based defaults for container execution.
  # (These are safe dev values; production must set real secrets.)
  sed -i -E 's#^DATABASE_URL=.*#DATABASE_URL=postgres://ads:ads@postgres:5432/ads#g' .env
  sed -i -E 's#^REDIS_URL=.*#REDIS_URL=redis://redis:6379#g' .env
  sed -i -E 's#^GATEWAY_REDIS_URL=.*#GATEWAY_REDIS_URL=redis://redis:6379#g' .env
  sed -i -E 's#^OFFERS_SCHEDULER_REDIS_URL=.*#OFFERS_SCHEDULER_REDIS_URL=redis://redis:6379#g' .env

  corepack pnpm install --frozen-lockfile

  corepack pnpm build
  corepack pnpm lint
  corepack pnpm typecheck

  corepack pnpm -C apps/ads-api smoke
  corepack pnpm -C apps/llm-gateway smoke
  corepack pnpm -C packages/sdk smoke
  corepack pnpm -C packages/react smoke
  corepack pnpm -C apps/ads-worker smoke
'
