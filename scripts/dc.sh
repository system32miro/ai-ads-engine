#!/usr/bin/env bash
set -euo pipefail

# Thin wrapper so humans + subagents run everything in containers.
# Usage examples:
#   ./scripts/dc.sh up -d postgres redis
#   ./scripts/dc.sh run --rm dev pnpm -v

exec docker compose "$@"
