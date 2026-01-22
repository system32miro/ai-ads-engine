# 🔬 Análise Técnica Detalhada: ChatGPT Android v1.2026.013

**Data**: 2026-01-20  
**Versão Analisada**: v1.2026.013 (Build 2601320) - 19 Janeiro 2026  
**Contexto**: 3 dias após o anúncio oficial da OpenAI sobre publicidade

---

## 📑 Índice

1. [🎨 Componentes de UI](#-componentes-de-ui)
2. [📊 Sistema de Analytics/Eventos](#-sistema-de-analyticseeventos)
3. [🔍 Feature Flags e Experimentos](#-feature-flags-e-experimentos)
4. [🏷️ Sistema Beacon (Tracking)](#-sistema-beacon-tracking)
5. [🛒 Integração Commerce](#-integração-commerce)
6. [📋 Conclusões](#-conclusões)

---

## 🎨 Componentes de UI

### Content Types para Ads

O sistema de anúncios usa tipos de conteúdo específicos:

| Content Type | Propósito |
|--------------|-----------|
| `BazaarContent` | Container principal de anúncios na conversa |
| `SearchAdsContent` | Conteúdo específico de search ads |
| `adsContent` | Campo JSON para dados de ads |
| `bazaar_content` | Campo JSON do sistema Bazaar |
| `bazaar_data` | **NOVO** - Dados adicionais do Bazaar |

### Carrossel de Anúncios

O carrossel usa `CarouselLayoutManager` do Material Design:

```
SearchAdsCarousel
  ├── preamble (texto "Patrocinado")
  ├── adsRequestId (tracking ID)
  └── ads[] (array de SearchAd)
        ├── companyName
        ├── creativeId
        ├── title, body
        ├── imageUrl, faviconUrl
        └── target (URL de destino)
```

### Banners do Sistema Beacon

| Banner Type | Propósito |
|-------------|-----------|
| `BeaconBanner` | Banner promocional |
| `BeaconBottomSheet` | Bottom sheet promocional |
| `beacon_banner_cta` | Call-to-Action do banner |
| `beacon_modal_info` | Modal informativo |

### Strings de UI Não Encontradas

⚠️ Strings como "Sponsored", "Patrocinado", "Advertisement" **não foram encontradas** nos DEX files. Provavelmente:
- Vêm do servidor dinamicamente
- Estão em splits de idioma não analisados
- Campo `preamble` é preenchido pelo backend

---

## 📊 Sistema de Analytics/Eventos

### Plataforma de Analytics

O ChatGPT usa **múltiplos sistemas de analytics**:

| Sistema | Propósito |
|---------|-----------|
| **Statsig** | Feature flags e A/B testing |
| **Protobuf Analytics** | Eventos estruturados |
| **Datadog** | Telemetria e tracking |
| **Beacons** | Tracking de impressões |

### Eventos de Impressão Identificados

```java
// Protobuf Analytics Events
protobuf_analytics_events/v1/ChatgptImageHomeImpression
protobuf_analytics_events/v1/ChatgptImagePromptImpression
protobuf_analytics_events/v1/ChatgptAppDirectoryImpression
protobuf_analytics_events/v1/ChatgptImageHomeNuxImpression
protobuf_analytics_events/v1/ChatgptImageLightboxImpression
protobuf_analytics_events/v1/ChatgptImagePhotoBoothStyleImpression
protobuf_analytics_events/v1/ChatgptImageSelectionDialogImpression
protobuf_analytics_events/v1/ChatgptImageSoraHolidayPromoImpression
protobuf_analytics_events/v1/ChatgptImagePhotoBoothEntrypointImpression
```

### Campos de Tracking

| Campo | Propósito |
|-------|-----------|
| `impression_id` | ID único da impressão |
| `ad_unit_id` | ID da unidade de anúncio |
| `advertiser` | Informações do anunciante |
| `advertiserId` | ID do anunciante |
| `creativeId` | ID do criativo |
| `ads_content` | Conteúdo do anúncio |
| `limit_ad_tracking` | Flag de opt-out do utilizador |
| `advertiserTrackingEnabled` | Se tracking está ativado |

### Campos de Impressão

```json
{
  "impression_id": "uuid",
  "daysWithImpressions": 0,
  "firstImpressionDate": "timestamp",
  "lastImpressionDate": "timestamp",
  "limitOneImpressionPerDay": true,
  "maxImpressions": 10
}
```

### Métodos de Tracking Identificados

```kotlin
// Commerce/Checkout
CheckoutSheetContent$trackImpression(
    timestamp: Instant,
    analyticsService: AnalyticsService,
    params: Map,
    viewModel: CheckoutViewModel,
    paymentOption: PaymentOption,
    paymentMethod: PaymentMethod
)

// Beacon System
analytics_event_tracked
log_event
send_event
track
```

---

## 🔍 Feature Flags e Experimentos

### Sistema Statsig

O ChatGPT usa **Statsig** para feature flags e A/B testing:

```kotlin
// Endpoints Statsig
STATSIG-API-KEY
STATSIG-CLIENT-TIME
STATSIG-SDK-TYPE
STATSIG-SDK-VERSION
STATSIG-STABLE-ID

// Cache
Statsig.CACHE_BY_USER
Statsig.CACHE_KEY_MAPPING
Statsig.LOCAL_OVERRIDES
Statsig.STICKY_DEVICE_EXPERIMENTS
```

### Métodos de Feature Gate

| Método | Propósito |
|--------|-----------|
| `check_gate` | Verificar se feature está ativa |
| `get_experiment` | Obter dados do experimento |
| `is_experiment_active` | Verificar se experimento está ativo |
| `is_user_in_experiment` | Verificar se utilizador está no experimento |

### Flags Relacionados a Funcionalidades

```
// Habilitação de features
images_home_entrypoint_enabled
images_home_nux_enabled
images_lightbox_layout_enabled
search_enabled
go_plan_enabled
google_pay_enabled
pin_shortcut_enabled

// Configurações de experimentos
experiment_override_settings
experiment_overrides
experiments
feature_flags
feature_gates
```

### Variantes de Experimentos

```
account_disclosure_screen_variant
calpico_top_bar_action_variant
composer_send_icon_envelope_variants
continue_with_google_color_variant
continue_with_google_position_variant
login_passwordless_variant
```

### Dados de Experimento

```kotlin
data class ExperimentData(
    val allocatedExperiment: String,
    val allocatedExperimentName: String,
    val isExperimentActive: Boolean,
    val isUserInExperiment: Boolean,
    val experimentAssignments: Map,
    val experimentsData: Any
)
```

---

## 🏷️ Sistema Beacon (Tracking)

### Tipos de Beacon

| Beacon | Propósito |
|--------|-----------|
| `BeaconBanner` | Banner principal |
| `BeaconBottomSheet` | Bottom sheet |
| `BeaconId` | Identificador único |
| `BeaconActionItemId` | ID de ação |
| `android_beacon` | Beacon nativo Android |

### Campos do Sistema Beacon

```json
{
  "beacon_id": "uuid",
  "beaconName": "banner_name",
  "beaconUiResponse": {...},
  "beacon_banner_info": {...},
  "beacon_banner_cta": "call_to_action",
  "beacon_bottom_sheet_info": {...},
  "beacon_modal_info": {...},
  "beacons": [...]
}
```

### Eventos de Beacon

| Evento | Propósito |
|--------|-----------|
| `customer_center_impression` | Impressão no centro de cliente |
| `paywall_impression` | Impressão de paywall |
| `personality_settings_impression` | Impressão de settings |
| `task_pause_survey_impression` | Impressão de survey |

---

## 🛒 Integração Commerce

### Classes de Commerce

```java
com.openai.feature.commerce.checkout.*
  ├── CheckoutSheetContainer
  ├── CheckoutSheetContent
  ├── CheckoutViewModel
  ├── PaymentMethod
  └── LeadingIcon$ImageIcon
```

### Connector de Shopping

```
connector:connector_openai_shopping
```

### Integração com Stripe

```kotlin
// Checkout Flow
CheckoutSheetContent$completeCheckout(
    PaymentSheet$FlowController,
    paymentOption: PaymentOption,
    paymentMethod: PaymentMethod
)
```

### Produtos Referenciáveis

```java
ContentReference$Product
openProduct(product: ContentReference$Product, reference: ContentReference)
```

---

## 📋 Conclusões

### 1. Sistema de Ads Pronto para Produção

✅ **Infraestrutura existe** (obfuscada mas funcional)
✅ **Tracking system completo** (impressions, clicks, beacons)
✅ **Feature flags via Statsig** (A/B testing pronto)
✅ **Commerce integration** (checkout nativo)

### 2. Campos Chave para Ads

| Campo | Status |
|-------|--------|
| `ads_content` | ✅ Presente |
| `bazaar_content` | ✅ Presente |
| `bazaar_data` | ✅ NOVO na V013 |
| `impression_id` | ✅ NOVO na V013 |
| `ad_unit_id` | ✅ NOVO na V013 |
| `advertiser` | ✅ NOVO na V013 |
| `limit_ad_tracking` | ✅ Opt-out disponível |

### 3. Sistema de Decisão (Feature Flags)

```
User Request
    │
    ▼
Statsig Check (check_gate, get_experiment)
    │
    ├── is_user_in_experiment? 
    │      ├── YES → Show ads (BazaarContent)
    │      └── NO  → Normal response
    │
    └── Targeting rules applied
           └── Country, Tier, Percentage
```

### 4. Fluxo de Analytics

```
Ad Impression
    │
    ▼
Generate impression_id
    │
    ▼
Track via Beacons
    ├── beacon_banner_info
    ├── impression event
    └── advertiserTrackingEnabled check
    │
    ▼
Send to Analytics
    ├── Protobuf events
    ├── Statsig logging
    └── Datadog telemetry
```

---

## 📁 Ficheiros de Análise Criados

1. **`CHATGPT_ADS_ANALYSIS.md`** - Análise completa do sistema (V329)
2. **`DIFF_322_VS_329.md`** - Quando ads foram introduzidos
3. **`DIFF_329_VS_013.md`** - Evolução até V013
4. **`V013_DETAILED_ANALYSIS.md`** - Este documento

---

*Análise realizada via inspeção DEX, extração de strings, e cross-referencing de múltiplas versões do APK.*
