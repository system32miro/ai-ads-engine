# AI Ads Engine MVP Guide (Bazaar-style)

This guide describes the MVP architecture implemented in this repository: ads are delivered as **structured content** (`bazaar_content`) that UIs render explicitly.

---

## Goals

- Return ads as a separate structured module (`bazaar_content`) instead of mixing into LLM text.
- End-to-end measurement: impression → click → conversion with dedupe and attribution.
- Multi-tenant inventory: direct per publisher, plus optional global network fallback.
- Operability: admin CRUD, audit endpoints, and Prometheus metrics.
- Consent-aware tracking: respect opt-out by not storing user identifiers.

---

## Contracts (source of truth)

`packages/contracts` defines Zod schemas for:

- `DecideAdsRequest` / `DecideAdsResponse`
- `BazaarContent` and `SearchAdsCarousel`
- `ImpressionEvent`, `ClickEvent`, conversions payloads

Treat `adDataToken` as opaque on clients.

---

## Services

### `apps/ads-api`

Core responsibilities:

- `POST /v1/ads/decide`: eligibility → candidate retrieval → ranking → `bazaar_content`
- `POST /v1/ads/events`: ingest impressions/clicks (deduped)
- `GET /r/:token`: click source-of-truth + `302` redirect
- `POST /v1/ads/conversions`: conversion attribution (admin-only MVP)
- Admin CRUD and audit endpoints

### `apps/llm-gateway` (optional)

OpenAI-compatible Chat Completions proxy that:

- forwards upstream LLM responses unchanged
- calls `ads-api` for `ai_ads.surface="search"`
- injects `bazaar_content`
  - non-stream: extra JSON field
  - stream: final SSE chunk before `[DONE]`

### `apps/ads-worker`

Runs scheduled offer ingestion from configured `offer_sources` with locking and metrics.

---

## Inventory model

- Direct inventory: `advertisers`, `campaigns`, `creatives` scoped by `publisher_id`
- Network inventory: `publisher_id = NULL` used as global fallback
- Offer ingestion converts external catalogs into `creatives` (idempotent upsert + soft-delete)

---

## Eligibility & policy (MVP)

Minimum gating:

- tier/surface eligibility
- stable rollout percentage bucketing
- policy gate (blocked keywords/domains/categories + URL scheme allowlist)

No-fill reasons are recorded and exposed via metrics.

---

## Measurement (MVP)

- Impression: client sends after viewability threshold (React renderer does 500ms)
- Click: redirect logs first; optional client event merges metadata
- Conversion: attributed by `clickId` within `ADS_ATTRIBUTION_WINDOW_DAYS`

---

## How to run locally

See repo `README.md` for quickstart and smoke tests.

