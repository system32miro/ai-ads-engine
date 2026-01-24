# Gap Analysis: What’s Missing for a Full Production Ads System

**Date:** 2026-01-20  
**Scope:** High-level gaps when moving from “MVP engine” to a production-grade platform.

This repo already implements a large set of core primitives. This document lists what’s typically required beyond the MVP.

---

## Implemented in this repo (MVP)

- Decision API: `POST /v1/ads/decide` returning `bazaar_content`
- Event ingestion: `POST /v1/ads/events` with dedupe
- Click source-of-truth: `GET /r/:token` with server-side logging + redirect
- Conversions (MVP): admin-only conversion ingestion + attribution window
- Multi-tenant inventory: direct (`publisher_id`) + global network fallback
- Offers ingestion: JSON/CSV/URL → creatives (idempotent)
- Scheduled ingestion: `offer_sources` + `ads-worker` scheduler
- Policy/compliance MVP: blocked keywords/domains/categories + explainability
- Observability: Prometheus metrics + admin/publisher JSON metrics
- Hardening: CORS allowlist, rate limiting, least-privilege publisher scopes

---

## Critical gaps for production (P0)

- **SLOs and reliability**: retries/backoffs, circuit breakers, staged rollouts
- **Publisher onboarding UX**: self-serve onboarding, docs, dashboards
- **Advertiser workflows**: approvals, creative QA, policy enforcement pipeline
- **Fraud/abuse**: bot filtering, click spam detection, anomaly alerts
- **Billing**: invoicing, refunds, tax/VAT, payment processing, dispute handling

---

## Important operational gaps (P1)

- **Data warehouse export**: BigQuery/Snowflake pipelines
- **Alerting**: budget depletion, spend spikes, CTR anomalies
- **Access controls**: roles, per-publisher admin, audit logs
- **Connector ecosystem**: robust connectors and monitoring for offer sources

---

## Longer-term gaps (P2+)

- **Auction / eCPM ranking**: bidding, pacing, experimentation
- **Attribution enhancements**: postbacks, multi-touch, delayed conversions
- **Policy engine**: sensitive categories, allow/deny lists per publisher
- **Global compliance**: region-specific privacy constraints and retention

---

## Recommended next step

If you want to productize:

1. Make supply ingestion “set and forget” (offer sources + scheduler + alerts).
2. Make reporting accessible to publishers (dashboards + exports).
3. Build a minimal advertiser workflow (creative submission + approval + billing).

