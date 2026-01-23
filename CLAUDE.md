# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Development Commands

```bash
pnpm install                      # Install dependencies
pnpm build                        # Build all packages/apps (Turborepo)
pnpm dev                          # Dev mode for all packages
pnpm typecheck                    # Type-check all packages
pnpm lint                         # Lint all packages

# Run specific apps
pnpm -C apps/ads-api start        # Start API server (requires build first)
pnpm -C apps/demo-web dev         # Run React demo with Vite
pnpm -C apps/llm-gateway start    # OpenAI-compatible chat proxy + bazaar_content injection

# Infrastructure (optional)
docker compose up -d              # Start Postgres + Redis
cp .env.example .env              # Create local env file
```

## Architecture Overview

This is a **Turborepo monorepo** for an AI-native ads engine using the "Bazaar" pattern: ads are returned as structured content (`bazaar_content`) that clients render without interpretation.

### Package Dependency Graph

```
packages/contracts (Zod schemas - source of truth)
    ↓
packages/sdk (TypeScript client: decide + events)
    ↓
packages/react (SearchAdsCarousel + viewability tracking)
    ↓
apps/demo-web (Vite React demo)

packages/contracts
    ↓
apps/ads-api (Fastify: /v1/ads/decide, /v1/ads/events, /r/:token)
apps/ads-worker (background jobs placeholder)

apps/llm-gateway (OpenAI-compatible /v1/chat/completions + bazaar_content injection)
```

### Core Data Flow

1. **Client** calls `POST /v1/ads/decide` with user context (tier, geo, consent) and query context
2. **ads-api** runs eligibility checks → retrieves candidates → ranks → assembles `BazaarContent`
3. **Client** renders `SearchAdsCarousel` from `bazaar_content.ads_content`
4. **Viewability tracking**: React component fires impression events after 500ms visibility
5. **Clicks (source-of-truth)**: Browser hits `/r/:adDataToken` first (server logs + 302), then client can merge metadata via `POST /v1/ads/events`
6. **Conversions (MVP)**: `POST /v1/ads/conversions` attributes by `clickId` within `ADS_ATTRIBUTION_WINDOW_DAYS` (admin only)

### LLM Gateway Flow (Chat Completions)

1. App calls gateway `POST /v1/chat/completions` (OpenAI-compatible) and optionally includes `ai_ads` (surface, adUnitId, user/tier/country/consent)
2. Gateway forwards request upstream (OpenAI-compatible provider) and, when `ai_ads.surface="search"`, fetches `bazaar_content` from `ads-api`
3. Gateway returns the upstream model response unchanged **plus** `bazaar_content`:
   - Non-stream: `bazaar_content` is added to the JSON response
   - Stream: `bazaar_content` is injected as a final SSE chunk before `data: [DONE]`

### Key Contracts (packages/contracts)

- `BazaarContent`: Top-level wrapper with `ads_content` (SearchAdsCarousel) + optional debug info
- `SearchAd`: Individual ad with `adInstanceId`, `adDataToken`, `title`, `body`, `target`
- `DecideAdsRequest/Response`: API request/response schemas with Zod validation
- `ImpressionEvent`, `ClickEvent`: Event schemas for tracking

### Token System

`adDataToken` is treated as **opaque** by clients.

- Default: short opaque tokens stored in Redis with TTL (server resolves token → claims)
- Legacy: JWT support remains for compatibility in local/dev flows

Consent: when `consent.tracking=false`, the system avoids storing user identifiers (no `stableIdHash` in tokens/events) and skips user-level frequency capping.

## Coding Conventions

- **ESM only** (`"type": "module"` in all packages)
- **Zod schemas** in `packages/contracts` are the source of truth—don't duplicate
- **Immutable patterns**: Always create new objects, never mutate
- Prefer small composable modules over large handlers
- TypeScript strict mode with `noUncheckedIndexedAccess`

## Environment Variables (ads-api)

```
PORT=8787
HOST=0.0.0.0
PUBLIC_BASE_URL=http://localhost:8787
ADS_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:8788
ADS_TOKEN_SECRET=change-me        # REQUIRED (use a long random string in prod)
DATABASE_URL=postgres://ads:ads@localhost:5433/ads
REDIS_URL=redis://localhost:6379
ADMIN_API_KEY=dev-admin-key
DEMO_PUBLISHER_API_KEY=pub_demo-change-me
ADS_ROLLOUT_PERCENT=10            # Percentage of traffic to show ads
ADS_ATTRIBUTION_WINDOW_DAYS=7     # Click→conversion attribution window (days)
ADS_DEFAULT_CPM_MICROS=1000000
ADS_FREQ_CAP_IMPRESSIONS_PER_DAY=10
```

Tenancy: `POST /v1/ads/decide` requires `x-publisher-api-key` (direct inventory is scoped per publisher; `network` is global fallback).

## Environment Variables (llm-gateway)

```
GATEWAY_PORT=8788
GATEWAY_HOST=0.0.0.0
GATEWAY_PUBLIC_BASE_URL=http://localhost:8788
GATEWAY_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:8788
ADS_API_BASE_URL=http://localhost:8787
LLM_UPSTREAM_BASE_URL=https://api.openai.com
LLM_UPSTREAM_TIMEOUT_MS=60000

# Optional: protect gateway requests
# GATEWAY_API_KEY=change-me

# Optional: set if using a real provider
# LLM_UPSTREAM_API_KEY=sk-...

# Tip: for local testing without a provider:
# LLM_UPSTREAM_BASE_URL=mock
```
