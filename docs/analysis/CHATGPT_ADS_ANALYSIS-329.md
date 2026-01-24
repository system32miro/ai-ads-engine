# Reverse Engineering Notes: Ads System in ChatGPT Android (v1.2025.329)

**APK version:** 1.2025.329 (Build 2532228)  
**Package:** `com.openai.chatgpt`  
**Analysis date:** 2026-01-19  
**Method:** Static inspection of DEX strings and Kotlin serialization descriptors (no runtime instrumentation).

This document summarizes what can be inferred from a public Android build about an internal “Search Ads” / “Bazaar” style system: ads appear as **structured content** (not model text) and are rendered by the client UI.

Disclaimer: This is reverse-engineering research based on publicly distributed binaries. It does not represent official documentation and may be incomplete or incorrect.

---

## Executive summary

The Android client contains clear signals of:

- **A structured ads payload** (carousel + per-ad objects) compatible with “Bazaar content” style rendering.
- **Feature gating / experimentation** (Statsig-style flags and rollout logic).
- **A tracking pipeline** for impressions/clicks and server-side attribution tokens.
- **A network stack** that suggests GraphQL + cached variants and an experimentation service.

---

## Key artifacts (static)

- Kotlinx Serialization `SerialDescriptor` strings referencing `com.openai.feature.ads.data.*` (class names appear as *serial names*, while actual class names may be obfuscated).
- Model field names for:
  - `SearchAd`
  - `SearchAdsCarousel`
  - `Advertiser`
  - `AdTarget` / `AdTargetType`
  - `BazaarContent` / `bazaar_content` / `ads_content`
  - `EncodedAdData` / `adDataToken`-style fields used for tracking/attribution

---

## Inferred data model (high level)

### `SearchAdsCarousel`

- `type`
- `preamble` (label like “Sponsored”)
- `adsRequestId`
- `ads[]` (`SearchAd`)

### `SearchAd`

- `adInstanceId`
- `creativeId`
- `title`
- `body` (optional)
- `imageUrl` / `faviconUrl` (optional)
- `target` (`AdTarget`)
- `adDataToken` / encoded payload for tracking
- `advertiser` (optional)

### `AdTarget`

- `type` (for example `Url`)
- `value` (URL)

---

## Client-side rendering pattern

The client appears to follow a pattern similar to:

1. Response contains a **content list** that may include a `BazaarContent` element.
2. The UI recognizes `BazaarContent` and routes it to a specialized renderer (carousel).
3. The renderer fires:
   - **impression events** after viewability thresholds
   - **click events** on interaction
4. A redirect flow uses an encoded token so the server can:
   - log the click as the source-of-truth
   - redirect to a target URL

---

## Feature gating / rollout

Evidence suggests:

- Ads are gated by user tier/region/experiment bucket.
- A/B infrastructure is present and likely controls:
  - whether ads render at all
  - which surface(s) (“search” vs others) are eligible
  - percentage rollouts and safety blocks

---

## Notes for builders (mapping to this repo)

The implementation in this repository mirrors the same architecture:

- `ads-api` decides ads and returns `bazaar_content` (structured, UI-rendered).
- `llm-gateway` can attach `bazaar_content` to OpenAI-compatible Chat Completions responses.
- `/r/:token` implements click as source-of-truth, with optional client-side enrichment via events.
- Policy / audit tooling provides explainability and compliance-friendly operations.

