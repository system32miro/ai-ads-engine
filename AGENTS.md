# Repository Guidelines

## Project Structure & Module Organization

- `apps/`: runnable services and demos.
  - `apps/ads-api`: Decision API + event ingestion + click redirect.
  - `apps/ads-worker`: background jobs (MVP placeholder).
  - `apps/demo-web`: React demo that renders `bazaar_content`.
  - `apps/llm-gateway`: OpenAI-compatible `/v1/chat/completions` proxy that can attach `bazaar_content` (ads).
- `packages/`: shared libraries.
  - `packages/contracts`: source‑of‑truth types/schemas (Zod) for payloads and events.
  - `packages/sdk`: TypeScript client for `decide` + `events`.
  - `packages/react`: React renderer for `SearchAdsCarousel` + basic viewability tracking.
- `docs/`: research + product docs.

Docs subfolders:
- `docs/analysis/`, `docs/architecture/`, `docs/reports/`, `docs/articles/`, `docs/diagrams/`
- `docs/guides/AI_ADS_ENGINE_MVP.md`: implementation-oriented MVP design.

## Build, Test, and Development Commands

Monorepo tooling: `pnpm` + Turborepo.

- Install deps: `pnpm install`
- Build all packages/apps: `pnpm build`
- Start API (after build): `pnpm -C apps/ads-api start`
- Run demo web: `pnpm -C apps/demo-web dev`
- Start LLM gateway: `pnpm -C apps/llm-gateway start`
- Bring up infra (optional): `docker compose up -d`

## Coding Style & Naming Conventions

- TypeScript, ESM (`"type": "module"`), strict compiler options (see `tsconfig.base.json`).
- Runtime validation goes in `packages/contracts` (Zod). Avoid duplicating schemas in services/SDKs.
- Prefer small, composable modules (eligibility → match → rank → assemble) over “giant handlers”.
- Docs: keep diffs focused; match the document’s language/tone (PT/EN mix is OK).

## Testing Guidelines

Tests are currently smoke-level. Before opening a PR:

- Build everything: `pnpm build`
- Run API smoke test (requires Postgres/Redis + `.env`): `pnpm -C apps/ads-api smoke`
- If touching gateway behavior, validate both modes:
  - Non-stream: `POST /v1/chat/completions` returns `bazaar_content`
  - Stream: SSE includes a final `bazaar_content` chunk before `data: [DONE]`

## Commit & Pull Request Guidelines

Use clear, conventional commit subjects (example: `ads-api: add /v1/ads/decide eligibility`).

For PRs, include:

- A short summary of what changed and why.
- A note on API contract changes (update `packages/contracts` first).
- Screenshots for UI/diagram updates (if applicable).

## Security & Configuration Tips

- Never commit secrets (`.env` is ignored). Use `.env.example` as a template.
- For production, rotate `ADS_TOKEN_SECRET` and treat `adDataToken` as opaque (don’t log full tokens).
- Keep ads clearly separated/labelled; avoid mixing ad content into LLM responses.
- Consent: when `consent.tracking=false`, the system avoids storing user identifiers (no `stableIdHash` in tokens/events) and skips user-level frequency capping.
- Tenancy: `POST /v1/ads/decide` requires `x-publisher-api-key` (direct inventory is scoped per publisher; `network` is global fallback).
