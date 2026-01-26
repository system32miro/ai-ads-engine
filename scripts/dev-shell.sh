#!/usr/bin/env bash
set -euo pipefail

# Start infra (Postgres/Redis) and open a shell in the dev container.
./scripts/dc.sh up -d postgres redis
exec ./scripts/dc.sh run --rm dev bash
