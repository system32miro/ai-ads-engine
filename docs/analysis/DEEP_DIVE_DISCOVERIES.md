# Deep Dive Discoveries (v013)

**Date:** 2026-01-20  
**Scope:** Static analysis notes focusing on tracking and analytics structures.

Disclaimer: This document is reverse-engineering research based on publicly distributed binaries. It may be incomplete or incorrect.

---

## 1) Ad analytics event schema (serializer)

One of the most useful artifacts is a serializer describing an “ad event” payload with analytics fields such as:

```java
// Example serializer fields observed in DEX:
pluginGeneratedSerialDescriptor.k("id", false);
pluginGeneratedSerialDescriptor.k("version", false);
pluginGeneratedSerialDescriptor.k("type", false);
pluginGeneratedSerialDescriptor.k("timestamp_ms", false);
pluginGeneratedSerialDescriptor.k("network_name", false);
pluginGeneratedSerialDescriptor.k("placement", false);
pluginGeneratedSerialDescriptor.k("ad_unit_id", false);
pluginGeneratedSerialDescriptor.k("impression_id", false);
pluginGeneratedSerialDescriptor.k("app_user_id", false);
pluginGeneratedSerialDescriptor.k("app_session_id", false);
pluginGeneratedSerialDescriptor.k("revenue_micros", true);
pluginGeneratedSerialDescriptor.k("currency", true);
pluginGeneratedSerialDescriptor.k("precision", true);
pluginGeneratedSerialDescriptor.k("mediator_error_code", true);
```

### Revenue fields

- `revenue_micros`: revenue value in micros (1/1,000,000)
- `currency`: currency code (for example `USD`)
- `network_name`: name of the mediated network/provider (if present)

---

## 2) Impression tracking schema

Impression events appear to be first-class:

- Unique `impression_id`
- `ad_unit_id` for placement identification
- user/session identifiers (subject to tracking consent)

This supports a measurement model where **impressions** are counted explicitly and joined with clicks/conversions later.

---

## 3) What this repo implements

The open-source engine mirrors this in a minimal, operable way:

- `POST /v1/ads/events` accepts `impression` and `click` events (deduped).
- `/r/:token` logs clicks server-side before redirecting (source-of-truth).
- `adDataToken` is treated as opaque by clients; the server resolves claims via Redis.

