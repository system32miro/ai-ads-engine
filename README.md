# AI Ads Engine (Bazaar-style)

Ads como **conteúdo estruturado** (ex.: `bazaar_content`) para experiências de chat: o servidor decide, o cliente só renderiza.

## Quick start

Pré‑requisitos: Node.js (>=20), `pnpm`, Docker (opcional).

```bash
pnpm install
docker compose up -d
cp .env.example .env
pnpm build
pnpm -C apps/ads-api start
```

Nota: o `docker-compose.yml` expõe o Postgres em `localhost:5433` (para evitar conflito comum com `5432`). Ajusta `DATABASE_URL` no `.env` se precisares de outra porta.

## Smoke test

Com Postgres/Redis a correr e `.env` configurado:

```bash
pnpm -C apps/ads-api smoke
```

Valida o fluxo `decide → impression → click → /r/:token` e garante que clicks não são duplicados.

## Observabilidade

- JSON (admin): `GET /v1/admin/metrics?hours=1` (requer `x-admin-api-key`)
- Prometheus: `GET /metrics`

## Conversões (MVP)

- `POST /v1/ads/conversions` (requer `x-admin-api-key`) para registar conversões e fazer atribuição por `clickId` dentro da janela `ADS_ATTRIBUTION_WINDOW_DAYS`.

## Packages

- `apps/ads-api`: Decision API + event ingestion + redirect de click.
- `apps/demo-web`: demo (React) para renderizar `SearchAdsCarousel`.
- `packages/contracts`: tipos + schemas do payload e eventos.
- `packages/sdk`: SDK TypeScript (Node/browser) para `decide` e `events`.
- `packages/react`: componentes React (carousel + tracking).

## Docs

- `docs/guides/AI_ADS_ENGINE_MVP.md`: design do MVP.

## Demo (web)

```bash
pnpm -C apps/demo-web dev
```
