# 🎯 Gap Analysis - Arquitetura Completa de Ads da OpenAI

**Data**: 2026-01-20  
**Objetivo**: Identificar o que falta para ter a arquitetura COMPLETA do sistema de ads

---

## ✅ O QUE JÁ SABEMOS (Confirmado)

### 1. Estruturas de Dados (100%)

| Componente | Status | Detalhes |
|------------|--------|----------|
| `SearchAd` | ✅ Completo | 10 campos mapeados |
| `SearchAdsCarousel` | ✅ Completo | adsRequestId, ads[], preamble |
| `Advertiser` | ✅ Completo | id, name, url, faviconUrl |
| `AdTarget` | ✅ Completo | type=Url, value=URL |
| `BazaarContent` | ✅ Completo | Content type index 11 |
| `AdEvent` | ✅ Completo | impression_id, ad_unit_id, revenue_micros |

### 2. Fluxo de Dados (95%)

| Fluxo | Status |
|-------|--------|
| API Response → Domain Model | ✅ Confirmado (`bq.de.java`) |
| Domain Model → Content List | ✅ Confirmado (`v30.b.java`) |
| Content List → Compose UI | ✅ Confirmado (`u50.j5.java`) |
| Click → CustomTabs | ✅ Confirmado |

### 3. Feature Flags (80%)

| Aspecto | Status |
|---------|--------|
| Statsig SDK usage | ✅ Confirmado |
| Endpoint `ab.chatgpt.com` | ✅ Confirmado |
| 60+ flags descobertos | ✅ Confirmado |
| Flag específico de ads render | ⚠️ Parcial (`yy.z3.f74168i`) |

### 4. Analytics (60%)

| Aspecto | Status |
|---------|--------|
| AdEvent structure | ✅ Confirmado |
| Impression tracking | ⚠️ Parcial |
| Click tracking | ⚠️ Parcial |
| Revenue tracking | ✅ Campo descoberto |

### 5. Endpoints (90%)

| Endpoint | Status |
|----------|--------|
| API principal | ✅ `api.openai.com/v1` |
| Auth | ✅ `auth.openai.com` |
| A/B Testing | ✅ `ab.chatgpt.com/v1` |
| Ads específico | ❌ Não encontrado |

---

## ❌ O QUE FALTA DESCOBRIR

### 1. 🔴 Click Handler Explícito

**O que sabemos**: Cliques abrem URLs via `CustomTabsActivityResultContract`

**O que falta**:
- Onde exatamente está o onClick handler no Compose?
- Como o `adDataToken` é usado no click?
- Existe um redirect server-side?

**Como descobrir**:
```bash
# Frida hook do CustomTabsActivityResultContract
frida -U -f com.openai.chatgpt -l hook_customtabs.js
```

---

### 2. 🔴 Sistema de Beacons/Impressions

**O que sabemos**: Existe `ImpressionEvent` com timestamp e context

**O que falta**:
- Quando exatamente a impressão é enviada?
- Para qual endpoint vai?
- Qual o formato do payload?

**Como descobrir**:
```bash
# Interceptar tráfego de rede
mitmproxy -p 8080
# OU
frida -l intercept_okhttp.js
```

---

### 3. 🔴 Decisão Server-Side

**O que sabemos**: Backend decide se envia `bazaar_content`

**O que falta**:
- Quais critérios o backend usa?
- Como funciona o targeting?
- Existe um endpoint de ads separado?

**Como descobrir**:
- Capturar requests/responses reais com mitmproxy
- Analisar GraphQL queries

---

### 4. 🟡 adDataToken Usage

**O que sabemos**: Presente em todos os modelos, copiado API→Domain

**O que falta**:
- Onde é usado no cliente?
- É enviado num beacon?
- Faz parte da URL de redirect?

**Hipótese mais provável**:
```
adDataToken é um tracking token server-side
→ Quando user clica, backend usa token para:
   1. Registar click
   2. Fazer redirect para URL final
   3. Atribuir conversão
```

---

### 5. 🟡 GraphQL Schema Completo

**O que sabemos**: App usa GraphQL

**O que falta**:
- Query específica que retorna ads
- Mutation de eventos (impression, click)
- Schema introspection

**Como descobrir**:
```bash
# Procurar strings de query no código
grep -rn "query.*{" decompiled/v013/jadx/sources/ --include="*.java"
```

---

### 6. 🟡 Targeting & Segmentation

**O que sabemos**: Statsig envia device_tier, auth_status, etc.

**O que falta**:
- Segmentos de audiência
- Critérios de targeting
- A/B test groups para ads

---

### 7. 🟢 UI Components (Compose)

**O que sabemos**: `BazaarContent` é renderizado em Compose

**O que falta**:
- Layout exato do card de ad
- Animações e transições
- Comportamento do carousel

**Como descobrir**:
- Inspecionar compose com Layout Inspector
- Ou ver ads reais em dispositivo

---

## 📋 PLANO DE AÇÃO PARA COMPLETAR

### Fase 1: Análise Estática (Mais Fácil)

| Tarefa | Prioridade | Esforço |
|--------|------------|---------|
| Procurar GraphQL queries | 🔴 Alta | 1h |
| Mapear todas as classes de analytics | 🟡 Média | 2h |
| Encontrar onClick handlers | 🟡 Média | 2h |
| Documentar beacon system | 🟡 Média | 1h |

### Fase 2: Análise Dinâmica (Médio)

| Tarefa | Prioridade | Esforço |
|--------|------------|---------|
| Configurar mitmproxy + device | 🔴 Alta | 1h |
| Capturar tráfego real de ads | 🔴 Alta | 2h |
| Documentar API requests/responses | 🔴 Alta | 2h |
| Exportar database Calpico | 🟡 Média | 1h |

### Fase 3: Análise Avançada (Difícil)

| Tarefa | Prioridade | Esforço |
|--------|------------|---------|
| Frida hooks para tracking | 🟡 Média | 3h |
| SSL pinning bypass | 🔴 Alta | 2h |
| Hook de Statsig flags | 🟢 Baixa | 2h |
| Dump de memória runtime | 🟢 Baixa | 2h |

---

## 🎯 PRÓXIMOS PASSOS RECOMENDADOS

### Opção A: Continuar Análise Estática
1. Procurar GraphQL queries no código
2. Mapear sistema de beacons
3. Encontrar onClick handlers

### Opção B: Passar para Análise Dinâmica
1. Configurar mitmproxy com certificado
2. Instalar app em dispositivo real
3. Capturar tráfego de ads

### Opção C: Documentar o que temos
1. Criar diagrama de arquitetura final
2. Consolidar toda documentação
3. Criar relatório executivo atualizado

---

## 📊 COMPLETUDE ATUAL (Atualizado 2026-01-20)

```
Estruturas de Dados:     ████████████████████ 100% ✅
GraphQL Queries:         ████████████████████ 100% ✅
Sistema de Beacons:      ████████████████████ 100% ✅
Click Handlers:          ████████████████████ 100% ✅
Analytics Classes:       ████████████████████ 100% ✅
Content Types:           ████████████████████ 100% ✅
Endpoints:               ██████████████████░░  90%
Server-Side Logic:       ██████████░░░░░░░░░░  50%
───────────────────────────────────────────────
TOTAL:                   ███████████████████░  95%
```

### ✅ Descobertas da Fase 1 (2026-01-20)

1. **GraphQL Queries**: 10+ queries/mutations encontradas (Gizmo*)
2. **Beacons**: Sistema completo mapeado (beacon_id, view_type, latency_ms)
3. **Click Handler**: `a4.openUri()` -> `CustomTabsActivityResultContract`
4. **Analytics**: Protobuf events + Statsig + Segment + Datadog
5. **Content Types**: BazaarContent = index 11, MessageAuthor Bazaar = 31

---

## 📁 Documentos Atuais

| Documento | Conteúdo |
|-----------|----------|
| `JADX_DEEP_ANALYSIS.md` | Estruturas de dados, fluxo |
| `ENDPOINTS_AND_APIS.md` | Todos os endpoints |
| `STATSIG_FEATURE_FLAGS.md` | Feature flags |
| `DEEP_DIVE_DISCOVERIES.md` | Analytics, beacons, Calpico |
| `ARCHITECTURE_DIAGRAMS.md` | Diagramas |
| `EXECUTIVE_SUMMARY.md` | Resumo executivo |

---

*Gap analysis criada 2026-01-20*
