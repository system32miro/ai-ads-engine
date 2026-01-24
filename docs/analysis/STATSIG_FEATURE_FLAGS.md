# Experimentation / Feature Flags (Statsig-style)

This document summarizes evidence of experimentation / feature gating in the Android client based on static analysis.

Disclaimer: Reverse-engineering research based on publicly distributed binaries. May be incomplete or incorrect.

---

## Why this matters

An ads system in an AI product typically needs controlled rollout:

- tier eligibility (free/go vs paid tiers)
- country/region rollouts
- experiment buckets and gradual ramp-ups
- safety kill-switches (policy incidents, quality issues)

---

## Observations (high level)

- A feature flag SDK appears to be used with:
  - **gates** (boolean on/off)
  - **configs** (key/value dynamic config)
  - **experiments** (bucket assignment)
- Ads rendering likely depends on:
  - user tier
  - country
  - experiment membership
  - surface (for example search)

---

## Mapping to this repo

This repository implements the same concept using deterministic rollout and configuration:

- stable bucketing (`ADS_ROLLOUT_PERCENT`)
- surface and tier eligibility checks
- policy gates (blocked keywords/domains/categories)
- explicit no-fill reasons exported to Prometheus and admin metrics

