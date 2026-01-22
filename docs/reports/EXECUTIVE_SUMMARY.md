# 🎯 RESUMO EXECUTIVO: Engenharia Reversa do Sistema de Ads do ChatGPT Android

**Análise Completa**: 2026-01-20  
**Versões Analisadas**: v1.2025.322, v1.2025.329, v1.2026.013  

---

## 📊 O Que Descobrimos

### Timeline da Implementação de Ads

```
┌────────────────────────────────────────────────────────────────────┐
│                        EVOLUÇÃO DOS ADS                            │
├────────────────────────────────────────────────────────────────────┤
│                                                                    │
│  📅 Nov 22, 2025 - V322 (Baseline)                                 │
│     └── ❌ Sem infraestrutura de ads                               │
│                                                                    │
│  📅 Nov 28, 2025 - V329 (Ads Introduzidos)                        │
│     └── ✅ 14 classes em com.openai.feature.ads.data.*             │
│     └── ✅ Content.BazaarContent novo                              │
│     └── ✅ SearchAdsCarousel, AdTarget, EncodedAdData              │
│                                                                    │
│  📅 Jan 16, 2026 - Anúncio Oficial OpenAI                         │
│     └── 📢 "Vamos começar a testar ads nos EUA"                   │
│                                                                    │
│  📅 Jan 19, 2026 - V013 (Produção)                                │
│     └── 🔒 Classes obfuscadas                                      │
│     └── 🆕 impression_id, ad_unit_id, advertiser                  │
│     └── 🆕 bazaar_data, beacon_banner_cta                         │
│                                                                    │
└────────────────────────────────────────────────────────────────────┘
```

---

## 🏗️ Arquitetura do Sistema de Ads

### Modelo de Dados

```
BazaarContentWrapper
├── adsContent: SearchAdsCarousel
│   ├── preamble: "Patrocinado"
│   ├── adsRequestId: "uuid-tracking"
│   └── ads: List<SearchAd>
│       ├── adInstanceId
│       ├── advertiserId
│       ├── creativeId
│       ├── companyName
│       ├── title
│       ├── body
│       ├── imageUrl
│       ├── faviconUrl
│       ├── target: AdTarget
│       │   ├── type: "url"
│       │   └── value: "https://..."
│       └── encodedAdData
│           ├── version: 1
│           └── payload: "base64..."
└── debugInfo: AdsDebugInfo
```

### Quando os Ads Aparecem

| Trigger | Descrição |
|---------|-----------|
| `search_tool` | ChatGPT pesquisa na web |
| `bing_search` | Pesquisa via Bing |
| `browse` | Navegação de páginas |
| `deep_research` | Research aprofundado |

### Onde os Ads Aparecem

Os ads aparecem como `Content.BazaarContent` dentro das mensagens:

```
Message
├── Content.Markdown (texto normal)
├── Content.BazaarContent ← ANÚNCIOS AQUI
├── Content.Image
└── Content.Product (shopping)
```

---

## 📊 Sistema de Tracking

### Plataformas Utilizadas

| Sistema | Função |
|---------|--------|
| **Statsig** | Feature flags, A/B testing |
| **Beacons** | Tracking de impressões |
| **Protobuf Analytics** | Eventos estruturados |
| **Datadog** | Telemetria |

### Campos de Tracking

```json
{
  "impression_id": "uuid",
  "ad_unit_id": "slot-123",
  "advertiserId": "adv-456",
  "creativeId": "creative-789",
  "limit_ad_tracking": false,
  "advertiserTrackingEnabled": true
}
```

### Controlo do Utilizador

✅ **`limit_ad_tracking`** - O utilizador pode fazer opt-out  
✅ **`advertiserTrackingEnabled`** - Flag de consentimento

---

## 🔍 Feature Flags (Statsig)

### Como Funciona

```kotlin
// Verificar se ads estão ativos para o utilizador
if (statsig.checkGate("show_search_ads")) {
    // Mostrar ads
}

// Obter configuração do experimento
val experiment = statsig.getExperiment("ads_carousel_config")
```

### Flags Identificados

```
check_gate
get_experiment
is_experiment_active
is_user_in_experiment
feature_flags
feature_gates
experiments
```

---

## 🛒 Integração Commerce

O sistema de ads está integrado com **checkout nativo**:

```
Ad Click → Product Page → Checkout (Stripe) → Purchase
```

### Componentes

- `connector:connector_openai_shopping`
- `CheckoutSheetContainer`
- `CheckoutSheetContent`
- Integração com **Stripe PaymentSheet**

---

## 📁 Documentação Gerada

| Ficheiro | Conteúdo |
|----------|----------|
| `CHATGPT_ADS_ANALYSIS.md` | Análise completa V329 |
| `DIFF_322_VS_329.md` | Quando ads foram introduzidos |
| `DIFF_329_VS_013.md` | Evolução até produção |
| `V013_DETAILED_ANALYSIS.md` | UI, Analytics, Feature Flags |
| `EXECUTIVE_SUMMARY.md` | Este documento |

---

## 🎯 Conclusões Principais

### 1. Infraestrutura Completa
O sistema de ads está **100% implementado** no código. Inclui:
- Modelos de dados (SearchAd, AdTarget, etc.)
- Content type (BazaarContent)
- Tracking (Beacons, Analytics)
- Feature flags (Statsig)

### 2. Obfuscação de Produção
Entre V329 e V013, os nomes das classes foram **obfuscados**:
- V329: `com.openai.feature.ads.data.SearchAd` visível
- V013: Obfuscado, apenas campos JSON visíveis

### 3. Carrossel de Search Ads
Os anúncios aparecem como **carrossel horizontal** quando o ChatGPT pesquisa na web.

### 4. Opt-Out Disponível
O campo `limit_ad_tracking` indica que os utilizadores podem fazer opt-out da personalização.

### 5. Rollout Controlado
O sistema usa **Statsig** para A/B testing, permitindo rollout gradual por:
- País (EUA primeiro)
- Tier (Free, Go)
- Percentagem de utilizadores

---

## 🔮 O Que Esperar

Baseado na análise:

1. **Formato**: Carrossel horizontal de anúncios contextuais
2. **Label**: Campo `preamble` (provavelmente "Sponsored" ou equivalente)
3. **Trigger**: Ao pesquisar na web
4. **Tracking**: Impressões e cliques trackeados
5. **Commerce**: Checkout nativo possível

---

*Análise de engenharia reversa realizada via inspeção de ficheiros DEX do APK Android do ChatGPT.*
