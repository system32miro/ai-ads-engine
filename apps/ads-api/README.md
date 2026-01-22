# `ads-api`

HTTP service for:
- `POST /v1/ads/decide` → returns `bazaar_content` (SearchAdsCarousel)
- `POST /v1/ads/events` → ingests impression/click/conversion events
- `GET /r/:adDataToken` → click redirect (logs + `302` to target URL)
- `GET/POST/PUT/DELETE /v1/admin/*` → inventory CRUD (API-key protected)
- `GET /v1/admin/metrics` → basic delivery metrics (fill/CTR) for a time window

## Env vars

Use `.env.example` at repo root as a template.

Key vars:
- `PUBLIC_BASE_URL`: used to build absolute URLs (demo convenience)
- `ADS_TOKEN_SECRET`: HMAC secret for signing/verifying opaque `adDataToken` IDs
- `ADS_ROLLOUT_PERCENT`: stable rollout bucket (0–100)
- `DATABASE_URL`: Postgres connection string (inventory + migrations)
- `REDIS_URL`: Redis connection string (opaque token store)
- `ADMIN_API_KEY`: required for `/v1/admin/*` routes (`Authorization: Bearer ...` or `x-admin-api-key`)
- `ADS_FREQ_CAP_IMPRESSIONS_PER_DAY`: per-campaign frequency cap (impressions/day per user)
- `ADS_DEFAULT_CPM_MICROS`: used for simple budget pacing based on impressions (CPM/1000 per impression)

## Database

- Start infra: `docker compose up -d`
- Run migrations: `pnpm -C apps/ads-api db:migrate`
- Seed sample inventory (optional): `pnpm -C apps/ads-api db:seed`
