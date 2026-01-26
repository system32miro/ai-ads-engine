#!/usr/bin/env bash
set -euo pipefail

# Thin wrapper so humans + subagents run everything in containers.
# Usage examples:
#   ./scripts/dc.sh up -d postgres redis
#   ./scripts/dc.sh run --rm dev pnpm -v

if docker info >/dev/null 2>&1; then
  exec docker compose "$@"
else
  # In some environments the user isn't in the docker group.
  exec sudo -n docker compose "$@"
fi
