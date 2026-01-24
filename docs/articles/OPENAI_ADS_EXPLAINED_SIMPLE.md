# Ads in AI Apps (Simple Explanation)

This is a non-technical explanation of “Bazaar-style” ads: ads show up as separate cards/modules inside an AI app, instead of being mixed into the assistant’s text.

Disclaimer: The “ChatGPT Android” references are based on reverse-engineering research of public binaries, not official documentation.

---

## The core idea

An AI app can show sponsored content without changing what the assistant says, by rendering ads as a **separate UI module**.

Think:

- Assistant message (normal text)
- Sponsored cards (separate block, clearly labeled)

---

## Why this is different from “ads in text”

If ads are mixed into the assistant’s words, users can’t tell what is advice vs what is paid.

With structured content ads:

- the app labels it (“Sponsored”)
- the assistant text stays clean
- tracking is explicit (impression/click/conversion)

---

## How the flow works

1. The user asks something that looks like “search” (high intent)
2. The backend decides whether ads are allowed (policy + rollout)
3. If allowed, it returns a `bazaar_content` payload
4. The app renders sponsored cards and tracks impressions/clicks

---

## What this repo gives you

If you’re building an AI app and want monetization primitives:

- an ads decision API (`/v1/ads/decide`)
- event ingestion (`/v1/ads/events`)
- click source-of-truth redirect (`/r/:token`)
- policy gates and explainability
- metrics (Prometheus + JSON) and audit trails

