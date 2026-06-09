# AI Ads Engine (Bazaar-style)

Ads as **structured content** (for example `bazaar_content`) for chat and agent experiences: the server decides; the client renders.

This repo is an implementation-oriented, LLM-agnostic ads stack inspired by the "Bazaar" pattern discovered in client-side reverse engineering work (see `docs/`). It is not affiliated with OpenAI.

## What's unique

- **Ads are not model text**: ads ship as `bazaar_content` so UIs can render and label them without "prompt blending".
- **Click is source-of-truth**: `/r/:token` logs the click server-side before a `302`, then the client can merge metadata via `POST /v1/ads/events`.
- **Multi-tenant by default**: inventory is scoped by `publisher_id` (direct) with an optional global `network` fallback.
- **Auditable decisions**: debug/audit trail supports no-fill reasons, policy reasons, and per-ad reason codes.
- **Bootstrappable supply**: ingest offers from JSON/CSV/URL into normalized inventory, plus scheduled ingestion via `ads-worker`.

## Architecture

### System Overview

The AI Ads Engine follows a clear separation: the server makes all ad decisions, the client only renders structured content.

![Complete Architecture](docs/diagrams/Complete%20Architecture.png)

### Ads Decision Flow

When a request arrives, the system evaluates eligibility (user tier, geography, feature flags), matches relevant ads, and returns them as structured `bazaar_content`:

![Ads Decision Flow](docs/diagrams/ads-decision.png)

### Data Flow

The complete data flow from user query to ad impression tracking:

![Data Flow](docs/diagrams/DataFlow.png)

### Data Model

Ads are structured as `SearchAdsCarousel` containing multiple `SearchAd` entries, each with targeting, creative content, and tracking tokens:

![Data Model](docs/diagrams/DataModel.png)

### Tracking System

Impressions and clicks are tracked via a beacon system with full attribution:

![Tracking System](docs/diagrams/tracking-system.png)

> For more detailed architecture diagrams, see [`docs/architecture/`](docs/architecture/) and [`docs/diagrams/`](docs/diagrams/).

## Quick start (local)

### Recommended: container-only dev (no host deps)

This repo supports a container-only workflow so you don't install Node/pnpm deps on the host:

```bash
# start infra + open a dev shell
./scripts/dev-shell.sh

# inside the container shell:
cp .env.example .env
pnpm install --frozen-lockfile
pnpm build
pnpm -C apps/ads-api start
```

Run the full validation suite (build/lint/typecheck + smokes) in containers:

```bash
./scripts/ci.sh
```

### Alternative: host Node + pnpm

Prereqs: Node.js (>=20), `pnpm`, Docker (optional but recommended).

```bash
pnpm install
docker compose up -d
cp .env.example .env
pnpm build
pnpm -C apps/ads-api start
```

Note: `docker-compose.yml` exposes Postgres on `localhost:5433` to avoid the common `5432` conflict. Update `DATABASE_URL` in `.env` if you need a different port.

## Quick demo (one command)

On macOS/Linux:

```bash
bash scripts/demo.sh
```

This starts Postgres/Redis (Docker), builds the monorepo, runs `ads-api`, and launches the Vite demo UI.

## Tenancy (publisher keys)

`ads-api` serves **direct** inventory per publisher and can use global **network** inventory as fallback. For `POST /v1/ads/decide`, always include:

- Header: `x-publisher-api-key: <pub_...>`

For local dev, set `DEMO_PUBLISHER_API_KEY` in `.env` (seed will upsert the key for publisher `demo`).

## Key lifecycle (admin)

- List keys: `GET /v1/admin/publishers/:id/keys`
- Create key: `POST /v1/admin/publishers/:id/keys` (returns `{ apiKey }` once)
- Revoke: `POST /v1/admin/publishers/:id/keys/:keyId/revoke`
- Unrevoke (dev): `POST /v1/admin/publishers/:id/keys/:keyId/unrevoke`

Supported scopes (MVP):

- `ads:decide` (serve ads via `POST /v1/ads/decide`)
- `ads:metrics` (read reporting via `GET /v1/publisher/metrics`)

## Smoke tests

With Postgres/Redis running and `.env` configured:

```bash
pnpm -C apps/ads-api smoke
pnpm -C apps/llm-gateway smoke
pnpm -C packages/sdk smoke
pnpm -C packages/react smoke
pnpm -C apps/ads-worker smoke
```

## Supply bootstrap (offers)

Populate **network** inventory (global, `publisher_id = NULL`) from a catalog (JSON/CSV):

```bash
pnpm -C apps/ads-api offers:ingest -- --file offers/offers.json --source-id local_json
pnpm -C apps/ads-api offers:ingest -- --file offers/offers.csv --source-id local_csv
```

Populate **direct** inventory (scoped by publisher) by adding `--publisher-id`:

```bash
pnpm -C apps/ads-api offers:ingest -- --file offers/offers.json --source-id my_feed --publisher-id demo
```

URL ingestion (JSON/CSV) is also supported:

```bash
pnpm -C apps/ads-api offers:ingest -- --url https://example.com/offers.json --source-id partner_x
```

Notes:
- Ingestion is idempotent (upserts) and soft-deletes missing offers by marking them `archived`.
- CSV uses `|` as the `keywords` delimiter inside a cell.
- `--file` can be relative to the workspace root (for example `offers/offers.json`).

To validate quickly:

```bash
pnpm -C apps/ads-api offers:smoke
```

## Offer sources (scheduled ingestion)

To make ingestion operational, `ads-api` exposes offer sources (admin) and `ads-worker` runs scheduled ingestion:

- Create source (global/network): `POST /v1/admin/offer-sources` with `{ sourceId, url }`
- Create source (direct per publisher): `{ sourceId, url, publisherId: "demo" }`
- Run now: `POST /v1/admin/offer-sources/:id/run`
- List: `GET /v1/admin/offer-sources?status=active`

Run the scheduler:

```bash
pnpm -C apps/ads-worker start
```

Worker endpoints:

- `GET http://localhost:8790/healthz`
- `GET http://localhost:8790/metrics`

Disable worker HTTP with `WORKER_PORT=-1`.

## Observability

- JSON (admin): `GET /v1/admin/metrics?hours=1` (requires `x-admin-api-key`)
- JSON (publisher): `GET /v1/publisher/metrics?hours=1` (requires `x-publisher-api-key`)
- Prometheus:
  - `ads-api`: `GET http://localhost:8787/metrics`
  - `llm-gateway`: `GET http://localhost:8788/metrics`
  - `ads-worker`: `GET http://localhost:8790/metrics`

## Rate limiting

Redis-based and configurable via env:

- `ADS_RATE_LIMIT_DECIDE_PER_MIN` (by `publisher_id`)
- `ADS_RATE_LIMIT_EVENTS_PER_MIN` (by IP; increments by batch size)
- `ADS_RATE_LIMIT_REDIRECT_PER_MIN` (by IP)
- `GATEWAY_RATE_LIMIT_PER_MIN` (by publisher key when present, otherwise IP)

## CORS (browser)

For browser calls, configure allowlists (comma-separated):

- `ADS_CORS_ORIGINS` (ads-api)
- `GATEWAY_CORS_ORIGINS` (llm-gateway)

Server-to-server requests do not use `Origin` and are not blocked by CORS. Use `*` only for local dev.

## Policy / "Why this ad?" (MVP)

- `ads-api` applies a basic policy gate (blocked keywords/domains/categories + URL scheme allowlist).
- If `ADS_INCLUDE_DEBUG_INFO=true`, responses include `bazaar_content.__debug_info` with decision and policy details.
- In debug mode, no-fill decisions return `bazaar_content` with `ads_content: null` so debug info can still be attached.
- Audit endpoints (admin):
  - `GET /v1/admin/audit/ads-request/:adsRequestId` returns decision + served ads + events
  - `GET /v1/admin/audit/request/:requestId` also works for no-fill decisions (no `adsRequestId`)

## No-fill reasons (ops)

When no ads are returned:

- Prometheus: `ads_no_fill_total{reason=...,surface=...,tier=...,ad_unit_id=...}`
- Admin: `GET /v1/admin/metrics?hours=1` includes `noFillReasons[]`

When policy blocks a query, debug/audit includes specific reason codes, for example:

- `blocked_keyword:casino`
- `blocked_category:gambling`

## Conversions (MVP)

- `POST /v1/ads/conversions` (requires `x-admin-api-key`) records conversions and attributes by `clickId` within `ADS_ATTRIBUTION_WINDOW_DAYS`.

## Consent & privacy (MVP)

- When `consent.tracking=false`, the system avoids storing user identifiers (for example it does not include `stableIdHash` in tokens/events) and skips user-level frequency capping.

## Packages

- `apps/ads-api`: decision API + event ingestion + click redirect
- `apps/demo-web`: React demo that renders `SearchAdsCarousel`
- `apps/llm-gateway`: OpenAI-compatible `/v1/chat/completions` proxy that can attach `bazaar_content`
- `apps/ads-worker`: scheduled ingestion for offer sources
- `packages/contracts`: Zod schemas as source-of-truth
- `packages/sdk`: TypeScript client for `decide` + `events`
- `packages/react`: React carousel renderer + viewability tracking

## Docs

- `docs/guides/AI_ADS_ENGINE_MVP.md`: implementation design guide

## Demo (web)

```bash
pnpm -C apps/demo-web dev
```

The demo uses `VITE_PUBLISHER_API_KEY` to call `POST /v1/ads/decide`.

## LLM Gateway (Chat Completions)

Start the gateway:

```bash
pnpm -C apps/llm-gateway start
```

For local testing without a real provider, set `LLM_UPSTREAM_BASE_URL=mock` in `.env`.

Example (non-stream):

```bash
curl -s http://localhost:8788/v1/chat/completions \
  -H "content-type: application/json" \
  -H "x-publisher-api-key: $DEMO_PUBLISHER_API_KEY" \
  --data-binary @- <<'JSON' | cat
{
  "model": "mock",
  "messages": [{ "role": "user", "content": "best laptop for coding" }],
  "ai_ads": {
    "surface": "search",
    "adUnitId": "search_carousel_1",
    "user": { "stableId": "demo-user-7", "tier": "free", "country": "US", "consent": { "tracking": true } }
  }
}
JSON
```

Example (stream): add `"stream": true` and verify the gateway injects a final chunk containing `bazaar_content` before `data: [DONE]`.

## Contributing

See `CONTRIBUTING.md`.

## Security

See `SECURITY.md`.

## License

MIT — see `LICENSE`.

<!-- Froholdt webhook smoke test 2026-06-09T19:05:40Z -->
