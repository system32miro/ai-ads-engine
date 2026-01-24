#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "[demo] Created .env from .env.example"
fi

if command -v docker >/dev/null 2>&1; then
  docker compose up -d
  echo "[demo] Started Postgres + Redis via docker compose"
else
  echo "[demo] docker not found; skipping docker compose (you must provide Postgres + Redis)"
fi

pnpm install
pnpm build

echo "[demo] Starting ads-api + demo-web (Ctrl+C to stop)"

pnpm -C apps/ads-api start &
ADS_API_PID=$!

pnpm -C apps/demo-web dev &
DEMO_WEB_PID=$!

cleanup() {
  echo ""
  echo "[demo] Shutting down..."
  kill "$ADS_API_PID" "$DEMO_WEB_PID" 2>/dev/null || true
  wait "$ADS_API_PID" "$DEMO_WEB_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

wait "$ADS_API_PID" "$DEMO_WEB_PID"

