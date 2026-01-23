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

## Tenancy (publisher keys)

O `ads-api` serve inventory **direct** por `publisher` (e pode usar inventory **network** global como fallback). Para fazer `POST /v1/ads/decide`, inclui sempre:

- Header: `x-publisher-api-key: <pub_…>`

No modo local, define `DEMO_PUBLISHER_API_KEY` no `.env` (o `seed` cria a key para o publisher `demo`).

### Rotação / revogação de keys (admin)

- Listar keys: `GET /v1/admin/publishers/:id/keys`
- Criar key: `POST /v1/admin/publishers/:id/keys` (retorna `{ apiKey }` uma única vez)
- Revogar: `POST /v1/admin/publishers/:id/keys/:keyId/revoke`
- Reativar (dev): `POST /v1/admin/publishers/:id/keys/:keyId/unrevoke`

Uma key revogada deixa imediatamente de funcionar em `POST /v1/ads/decide` (e o gateway deixa de conseguir injetar ads).

## Smoke test

Com Postgres/Redis a correr e `.env` configurado:

```bash
pnpm -C apps/ads-api smoke
```

Valida o fluxo `decide → impression → click → /r/:token` e garante que clicks não são duplicados.

## Observabilidade

- JSON (admin): `GET /v1/admin/metrics?hours=1` (requer `x-admin-api-key`)
- Prometheus: `GET /metrics`

## Rate limiting

Rate limiting é feito via Redis e é configurável por env:

- `ADS_RATE_LIMIT_DECIDE_PER_MIN` (por `publisher_id`)
- `ADS_RATE_LIMIT_EVENTS_PER_MIN` (por IP; incrementa por batch size)
- `ADS_RATE_LIMIT_REDIRECT_PER_MIN` (por IP)
- `GATEWAY_RATE_LIMIT_PER_MIN` (por publisher key quando presente, senão por IP)

## CORS (browser)

Para chamadas a partir de browsers, configura allowlists (CSV):

- `ADS_CORS_ORIGINS` (ads-api)
- `GATEWAY_CORS_ORIGINS` (llm-gateway)

Dica: requests server-to-server não usam `Origin` e não são bloqueados por CORS. Usa `*` apenas em dev.

## Conversões (MVP)

- `POST /v1/ads/conversions` (requer `x-admin-api-key`) para registar conversões e fazer atribuição por `clickId` dentro da janela `ADS_ATTRIBUTION_WINDOW_DAYS`.

## Consentimento & privacidade (MVP)

- Quando `consent.tracking=false`, o sistema evita guardar identificadores de utilizador (ex.: não inclui `stableIdHash` em tokens/eventos) e ignora frequency capping por user.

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

Nota: o demo usa `VITE_PUBLISHER_API_KEY` para chamar `POST /v1/ads/decide`.

## LLM Gateway (Chat Completions)

O `apps/llm-gateway` é um proxy compatível com `/v1/chat/completions` que pode anexar `bazaar_content` (ads) em `search/browse`.

```bash
pnpm -C apps/llm-gateway start
```

Para testar sem provider real, define `LLM_UPSTREAM_BASE_URL=mock` no `.env`.

Exemplo (non-stream):

```bash
curl -s http://localhost:8788/v1/chat/completions \
  -H "content-type: application/json" \
  -H "x-publisher-api-key: $DEMO_PUBLISHER_API_KEY" \
  --data-binary @- <<'JSON' | cat
{
  "model": "mock",
  "messages": [{ "role": "user", "content": "best laptop for coding" }],
  "ai_ads": {
    "surface": "search",
    "adUnitId": "search_carousel_1",
    "user": { "stableId": "demo-user-7", "tier": "free", "country": "US", "consent": { "tracking": true } }
  }
}
JSON
```

Exemplo (stream): adiciona `"stream": true` e confirma que o gateway injeta um chunk final com `bazaar_content` antes de `data: [DONE]`.
