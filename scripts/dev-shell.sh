#!/usr/bin/env bash
set -euo pipefail

# Start infra (Postgres/Redis) and open a shell in the dev container.
./scripts/dc.sh up -d postgres redis
./scripts/dc.sh run --rm dev-init >/dev/null
exec ./scripts/dc.sh run --rm dev bash -lc 'export PATH="/workspace/scripts:$PATH"; corepack prepare pnpm@10.19.0 --activate && echo "Use: pnpm <cmd> (wrapper via corepack)" && bash'
