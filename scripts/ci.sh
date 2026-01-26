#!/usr/bin/env bash
set -euo pipefail

# Container-only CI/local validation.
# Runs installs/build/lint/typecheck + smoke tests.

./scripts/dc.sh up -d postgres redis

./scripts/dc.sh run --rm dev bash -lc '
  corepack enable
  corepack prepare pnpm@10.19.0 --activate

  pnpm install --frozen-lockfile

  pnpm build
  pnpm lint
  pnpm typecheck

  pnpm -C apps/ads-api smoke
  pnpm -C apps/llm-gateway smoke
  pnpm -C packages/sdk smoke
  pnpm -C packages/react smoke
  pnpm -C apps/ads-worker smoke
'
