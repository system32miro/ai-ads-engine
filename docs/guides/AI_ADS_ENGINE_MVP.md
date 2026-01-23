# AI Ads Engine (Bazaar-style) — MVP Design Doc

Este documento define uma arquitetura **implementável** para um motor de ads “AI-native” inspirado no padrão descrito nesta pasta `docs/`:
ads como **Content Type** (ex.: `bazaar_content`) que o cliente apenas renderiza, enquanto **toda a decisão** vive no servidor.

## Objetivos

- Injetar ads como **conteúdo estruturado** (não texto) num pipeline de chat.
- Suportar rollout controlado (tier/geo/%), experiências e configs.
- Tracking end-to-end de impression/click com atribuição robusta.
- Permitir múltiplas fontes de inventário (campanhas diretas + rede).
- Ser “UI-agnostic”: web/mobile renderizam o mesmo payload.

## Não‑objetivos (MVP)

- RTB/leilão complexo, ML de ranking, ou billing completo.
- UI de console completa (apenas esqueleto).
- “Personalização profunda” baseada em perfis; começar com contextual + consent.

## Contrato (payload) — `bazaar_content`

Formato canónico para clientes:

- `bazaar_content: BazaarContent | null`
  - `ads_content: SearchAdsCarousel | null`
  - `__debug_info?: AdsDebugInfo` (apenas modo debug)
- `SearchAdsCarousel`
  - `type: "SearchAdsCarousel"`
  - `adsRequestId: string`
  - `preamble: string` (ex.: “Sponsored/Patrocinado”)
  - `ads: SearchAd[]`
- `SearchAd`
  - `adInstanceId`, `creativeId`, `advertiserId`
  - `title`, `body`, `imageUrl?`, `faviconUrl?`
  - `target: { type: "Url", value: string }`
  - `adDataToken: string` (token opaco assinado; ver “Tokens”)

Notas:

- Em modo normal (debug off), quando não há ads: `bazaar_content = null`.
- Em modo debug (`ADS_INCLUDE_DEBUG_INFO=true`), decisões no-fill retornam `bazaar_content` com `ads_content = null` para anexar `__debug_info` (ex.: `noFillReason`, `queryPolicy.reasonCodes`).

## Serviços (MVP)

### `ads-api` (HTTP)

Endpoints:

- `POST /v1/ads/decide`
  - entrada: contexto (query/intent/surface), user (tier/geo/locale/consent), placement (ad_unit).
  - saída: `bazaar_content` (carousel) ou `null` (no-fill; exceto debug).
- `POST /v1/ads/events`
  - entrada: `impression|click|conversion` + `adDataToken` + metadados.
  - saída: `202 Accepted`.
- `GET /r/:adDataToken` (recomendado)
  - valida token, regista click e faz `302` para o `target.value`.

Admin/audit:

- `GET /v1/admin/audit/ads-request/:adsRequestId` → decisão + ads servidos + events.
- `GET /v1/admin/audit/request/:requestId` → funciona também quando não existe `adsRequestId` (no-fill).

### `ads-worker` (jobs)

- agregações (CTR/fill/eCPM), pacing e dedupe.
- export (futuro) para warehouse.

## Pipeline de decisão (server-side)

1) **Eligibility/Gating**
- regras: tier (Free/Go), país, surface “search-like”, % rollout, consent.
- provider: rules engine local (MVP) → Statsig/LaunchDarkly (opcional).

2) **Context Builder**
- classifica intenção e extrai entidades/categorias (heurística no MVP).

3) **Candidate Retrieval**
- campanhas diretas (Postgres) + fallback para “rede” (connector opcional).

4) **Ranking + Policy**
- score simples: relevância + payout − penalizações (safety/diversidade).
- aplica constraints: budget, frequency cap, bloqueios.

5) **Assemble**
- gera `adsRequestId`, `adInstanceId`, e `adDataToken` por ad.
- monta `SearchAdsCarousel`.

## Tokens e atribuição

`adDataToken` deve ser **opaco** e verificável no servidor:

- Opção A (recomendada): token aleatório curto (ID) que referencia um store (Redis/DB) com TTL.
- Opção B (stateless): JWT/compact token assinado com `exp` e claims mínimos (mais longo; sem revogação fácil).

Implementação neste repo: **Opção A com Redis** — o token é `tokenId.sig` (HMAC do ID) e as claims vivem no Redis com TTL.

## Data model (Postgres)

Config:
- `advertisers`, `campaigns`, `creatives`, `ad_units`
- `targeting_rules`, `budgets`

Eventos:
- `impressions`, `clicks`, `conversions`

Real-time:
- Redis para frequency caps + idempotency keys.

## Ética, transparência e segurança

- Ads sempre rotulados (`preamble`) e renderizados como “módulo separado”.
- “Why this ad?” (metadados explicáveis) como campo opcional futuro.
- Respeitar opt‑out: `consent.personalization=false` → apenas contextual + logging mínimo.
- Bloquear tópicos sensíveis (policy denylist) no server-side.

## Roadmap (após MVP)

- embeddings + vector search (pgvector)
- pacing avançado e experimentos
- fraude (click spam, bots) e quality score
- console completo (approval de criativos + billing)
- conectores de rede (fallback inventory)
