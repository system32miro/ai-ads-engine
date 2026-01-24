# ChatGPT Android Ads Architecture (Reverse Engineering) — Blog Draft

This article is a public-facing explanation of what the ads system looks like in the Android client, based on static analysis of publicly distributed APKs.

Disclaimer: This is reverse-engineering research, not official documentation, and may be incomplete or incorrect. This repo is not affiliated with OpenAI.

---

## TL;DR

The Android client appears to support a “Bazaar-style” ads system where:

- Ads are delivered as **structured content** (`bazaar_content` / `ads_content`), not model text.
- A carousel UI renders ads and emits viewability-based impression events.
- Clicks are tracked via an encoded token and can be made server-side source-of-truth via redirect.
- Rollout is controlled by feature gates / experiments (tier + country + bucket).

---

## What “Bazaar-style” means (in plain terms)

Instead of injecting sponsored text into the assistant response, the backend returns an extra block like:

- `bazaar_content`: structured JSON that the UI can render as cards

This keeps the assistant’s text answer and the sponsored module separate by design.

---

## The payload shape (high level)

From serialization descriptors, the payload includes:

- `SearchAdsCarousel`: `preamble` ("Sponsored"), `adsRequestId`, `ads[]`
- `SearchAd`: `adInstanceId`, `creativeId`, `title`, `body`, media URLs, `target`, and an attribution token
- `Advertiser`: `id`, `name`, `url`, optional `faviconUrl`

---

## Data flow (likely)

1. User asks a search-like question
2. Backend returns conversation content + optional `bazaar_content`
3. Client renders `SearchAdsCarousel` (cards)
4. Client tracks:
   - impression after a visibility threshold
   - click on interaction
5. Redirect + token enable server-side click logging and attribution

---

## Why this matters for builders

The “structured content ads” approach:

- preserves trust (ads are clearly labeled and separable)
- simplifies UI integrations (render a known module)
- makes compliance and auditing easier (explicit reasons, explicit surfaces)

This repository implements the same architecture as an open-source reference:

- `ads-api`: decisioning + event ingestion + redirect
- `llm-gateway`: OpenAI-compatible Chat Completions proxy that can attach `bazaar_content`
- `sdk` / `react`: client utilities and renderer

