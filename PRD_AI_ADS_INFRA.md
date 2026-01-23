# PRD — AI Ads Infra (Bazaar‑style)

**Versão:** 0.1 (MVP)  
**Owner:** Carlos / Team  
**Data:** 2026-01-22  
**Status:** Draft para execução

---

## 1) Resumo

Construir uma plataforma de **Ads Infra para apps/agents de AI**: um “gateway + engine” que injeta anúncios como **conteúdo estruturado** (ex.: `bazaar_content`) **separado do texto do LLM**, com **tracking end‑to‑end** (impression/click/conversion), **atribuição**, e **compliance**.

O MVP foca-se em:
- **SaaS hosted**
- **Gateway compatível com Chat Completions** (primeiro)
- Inventário **direct + afiliados/commerce (1 vertical)**
- Ads **apenas em `search/browse`** (momentos de alta intenção)
- **Consent/opt‑out** desde o início

---

## 2) Problema

Apps e agentes de AI querem monetizar sem:
- misturar ads com o texto do modelo (perda de confiança)
- implementar adtech (inventário, tracking, atribuição, reporting, compliance)
- lidar com fraudes e discrepâncias de métricas

Advertisers/partners querem:
- inventário com intenção (queries comerciais)
- medição confiável e reporting
- controlo de brand safety e compliance

---

## 3) Objetivos (MVP)

**O1. Integração rápida (horas, não semanas)**  
SDK/gateway com contrato familiar (Chat Completions) e UI agnóstica.

**O2. Confiança por design**  
Ads como **módulo separado**, sempre rotulado (“Sponsored”).

**O3. Medição robusta**  
Click **server‑side source‑of‑truth** + dedupe + atribuição de conversões.

**O4. Operável**  
Admin API + métricas (JSON + Prometheus) suficientes para operar e debugar.

**O5. Compliance mínimo viável**  
Opt‑out/consent aplicado no `decide` e no tracking.

---

## 4) Não‑objetivos (MVP)

- RTB/auction programático completo (OpenRTB), billing complexo, ad mediation generalista
- Personalização profunda baseada em perfis (começar por contextual)
- Console completo de advertiser (apenas admin interno)
- Detecção avançada de fraude (apenas guardrails básicos)

---

## 5) Utilizadores e clientes

### 5.1 Clientes (B2B)
- Apps consumer de AI (web/mobile) com `search/browse` e intenção comercial
- Builders pequenos (frameworks, chat UIs) que querem monetização plug‑and‑play

### 5.2 Utilizadores finais (B2C)
- Utilizadores Free/Go (ou tiers equivalentes), com opção de opt‑out

---

## 6) Proposta de valor

Para apps/agents:
- “Liga e funciona”: ads em formato Bazaar + tracking + métricas
- Sem contaminar respostas do LLM
- Uma integração para múltiplas fontes de inventário

Para advertisers/partners:
- Inventário de alta intenção (search/browse)
- Atribuição consistente (click redirect + conversion)
- Reporting consistente e exportável

---

## 7) Produto (MVP): componentes

### 7.1 Gateway (Chat Completions first)
Um proxy HTTP que expõe `/v1/chat/completions` (compatível) e:
1) encaminha para um provider de LLM
2) detecta `search/browse` (via “surface” e/ou tool‑use)
3) chama o Ads Engine (`/v1/ads/decide`)
4) devolve resposta do LLM + `bazaar_content` como bloco separado

**Requisitos MVP**
- request/response compatíveis com Chat Completions
- modo streaming (SSE) com evento final para `bazaar_content`
- timeouts e fallback: se Ads Engine falhar, resposta do LLM continua

### 7.2 Ads Engine Core (já existente, evolutivo)
Serviço que decide ads e recebe eventos:
- `POST /v1/ads/decide` → retorna `bazaar_content` (carousel)
- `POST /v1/ads/events` → impression/click (+ dedupe)
- `GET /r/:token` → click source‑of‑truth + redirect
- `POST /v1/ads/conversions` → conversões + atribuição (MVP)

### 7.3 Inventário
Inventário mínimo:
- **Direct**: advertisers/campaigns/creatives no Postgres
- **Commerce/Afiliados (1 vertical)**: feed/connector simples que devolve “ofertas” como `SearchAd`

---

## 8) UX/Conteúdo

Princípios:
- Ads **sempre rotulados** (“Sponsored/Patrocinado”)
- Ads **não alteram** o texto do LLM
- Renderização UI‑agnóstica via `bazaar_content`

Formato:
- `SearchAdsCarousel` com `adsRequestId`, `preamble` e lista de `SearchAd`

---

## 9) Tracking e atribuição

### 9.1 Eventos
- Impression: enviado pelo client quando viewability mínima é atingida
- Click: **registrado no redirect** `/r/:token` (source‑of‑truth) e completado via event do client (merge)
- Conversion: registada via endpoint de conversões (MVP) e atribuída ao click

### 9.2 Atribuição (MVP)
- Atribuição por `clickId` dentro de `ADS_ATTRIBUTION_WINDOW_DAYS`
- Dedupe de clicks por `token_id`
- Dedupe de conversions por `conversion_id`

---

## 10) Compliance (MVP)

- Suporte a opt‑out (`limit_ad_tracking` / “tracking off”)
- Minimização de dados: guardar o mínimo necessário para medição
- Retenção: TTL/limites por tabela (definido no rollout do SaaS)
- Segurança: nunca logar tokens completos por defeito

---

## 11) Observabilidade

- **Prometheus**: `/metrics`
- **Admin JSON**: métricas agregadas para operação
- Logs estruturados (para debugging)

---

## 12) Métricas de sucesso

Primárias:
- # apps integradas
- activation rate: “tempo até first ad shown”

Secundárias:
- fill rate por `ad_unit_id`
- CTR e CVR (atribuído)
- latência adicionada p95 pelo gateway

---

## 13) Roadmap (alto nível)

### MVP (0–4 semanas)
- Gateway Chat Completions + streaming
- Consent/opt‑out aplicado end‑to‑end
- Direct + 1 vertical de afiliados/commerce
- Reporting básico + Prometheus

### V1 (4–12 semanas)
- Console básico (campanhas/criativos)
- Postbacks assinados para advertisers
- Policy engine (categorias sensíveis + allow/deny)
- Rate limiting + CORS allowlist + hardening de auth

### V2 (3–9 meses)
- Conectores network/mediation
- eCPM ranking/auction simples
- Fraud guardrails avançados
- Warehouse export (BigQuery/Snowflake)

---

## 14) Riscos e mitigação

- **Confiança/UX**: manter ads sempre separados do texto e rotulados.
- **Compliance**: lançar US first com arquitetura pronta para EU.
- **Discrepâncias de tracking**: source‑of‑truth no redirect + dedupe/merge.
- **Dependência de afiliados**: começar com 1 vertical e abstração de connector.

---

## 15) Decisões tomadas (MVP)

- SaaS hosted first
- Chat Completions first
- Direct + afiliados/commerce
- Ads apenas em `search/browse`
- Consent/opt‑out desde o início

