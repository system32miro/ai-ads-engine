# Executive Summary: Reverse Engineering of ChatGPT Android Ads System

**Analysis date:** 2026-01-20  
**Builds referenced:** v1.2025.322, v1.2025.329, v1.2026.013

Disclaimer: Reverse-engineering research based on publicly distributed binaries. Not official documentation; may be incomplete or incorrect. This repo is not affiliated with OpenAI.

---

## What we found

The Android client appears to contain a built-in ads system that follows a “Bazaar” pattern:

- Ads are represented as **structured content** (`bazaar_content` / `ads_content`), not assistant text.
- The UI renders a **SearchAdsCarousel**-like module with a `preamble` label (for example “Sponsored”).
- Tracking is explicit: impressions and clicks have IDs; clicks use an encoded token suitable for attribution.
- Rollout and eligibility are controlled by feature gating/experiments.

---

## Why this matters

For AI apps, this pattern solves common problems:

- **Trust**: ads are clearly separated from the assistant’s words.
- **UX control**: the UI decides how to render the module (cards, carousels).
- **Measurement**: tracking is explicit and can be server-side source-of-truth.
- **Compliance**: policy and consent can be applied at decision time.

---

## How this repo uses the same pattern

The open-source engine in this repository provides:

- `ads-api`: `decide` + `events` + redirect + conversions (MVP)
- `llm-gateway`: OpenAI-compatible Chat Completions proxy that can attach `bazaar_content`
- `sdk` + `react`: client utilities and renderer for `SearchAdsCarousel`
- `ads-worker`: scheduled ingestion of offer sources to bootstrap inventory

---

## Next steps for deeper certainty

To validate runtime behavior beyond static analysis:

- capture network traffic in a controlled environment (proxy/MITM)
- confirm endpoint paths and payloads
- verify experiment gates and rollout assignment

