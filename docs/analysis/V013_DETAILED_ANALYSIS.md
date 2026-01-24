# 🔬 Detailed Technical Analysis: ChatGPT Android v1.2026.013

**Date**: 2026-01-20  
**Version Analyzed**: v1.2026.013 (Build 2601320) - January 19, 2026  
**Context**: 3 days after OpenAI's official announcement about advertising

---

## 📑 Table of Contents

1. [🎨 UI Components](#-ui-components)
2. [📊 Analytics/Events System](#-analyticsevents-system)
3. [🔍 Feature Flags and Experiments](#-feature-flags-and-experiments)
4. [🏷️ Beacon System (Tracking)](#-beacon-system-tracking)
5. [🛒 Commerce Integration](#-commerce-integration)
6. [📋 Conclusions](#-conclusions)

---

## 🎨 UI Components

### Content Types for Ads

The ads system uses specific content types:

| Content Type | Purpose |
|--------------|---------|
| `BazaarContent` | Main ads container in conversation |
| `SearchAdsContent` | Specific search ads content |
| `adsContent` | JSON field for ads data |
| `bazaar_content` | Bazaar system JSON field |
| `bazaar_data` | **NEW** - Additional Bazaar data |

### Ads Carousel

The carousel uses Material Design's `CarouselLayoutManager`:

```
SearchAdsCarousel
  ├── preamble (text "Sponsored")
  ├── adsRequestId (tracking ID)
  └── ads[] (SearchAd array)
        ├── companyName
        ├── creativeId
        ├── title, body
        ├── imageUrl, faviconUrl
        └── target (destination URL)
```

### Beacon System Banners

| Banner Type | Purpose |
|-------------|---------|
| `BeaconBanner` | Promotional banner |
| `BeaconBottomSheet` | Promotional bottom sheet |
| `beacon_banner_cta` | Banner call-to-action |
| `beacon_modal_info` | Informational modal |

### UI Strings Not Found

⚠️ Strings like "Sponsored", "Patrocinado", "Advertisement" **were not found** in DEX files. They probably:
- Come from the server dynamically
- Are in language splits not analyzed
- The `preamble` field is filled by the backend

---

## 📊 Analytics/Events System

### Analytics Platform

ChatGPT uses **multiple analytics systems**:

| System | Purpose |
|--------|---------|
| **Statsig** | Feature flags and A/B testing |
| **Protobuf Analytics** | Structured events |
| **Datadog** | Telemetry and tracking |
| **Beacons** | Impression tracking |

### Identified Impression Events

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

### Tracking Fields

| Field | Purpose |
|-------|---------|
| `impression_id` | Unique impression ID |
| `ad_unit_id` | Ad unit ID |
| `advertiser` | Advertiser information |
| `advertiserId` | Advertiser ID |
| `creativeId` | Creative ID |
| `ads_content` | Ad content |
| `limit_ad_tracking` | User opt-out flag |
| `advertiserTrackingEnabled` | Whether tracking is enabled |

### Impression Fields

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

### Identified Tracking Methods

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

## 🔍 Feature Flags and Experiments

### Statsig System

ChatGPT uses **Statsig** for feature flags and A/B testing:

```kotlin
// Statsig Endpoints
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

### Feature Gate Methods

| Method | Purpose |
|--------|---------|
| `check_gate` | Check if feature is active |
| `get_experiment` | Get experiment data |
| `is_experiment_active` | Check if experiment is active |
| `is_user_in_experiment` | Check if user is in experiment |

### Feature-Related Flags

```
// Feature enablement
images_home_entrypoint_enabled
images_home_nux_enabled
images_lightbox_layout_enabled
search_enabled
go_plan_enabled
google_pay_enabled
pin_shortcut_enabled

// Experiment configurations
experiment_override_settings
experiment_overrides
experiments
feature_flags
feature_gates
```

### Experiment Variants

```
account_disclosure_screen_variant
calpico_top_bar_action_variant
composer_send_icon_envelope_variants
continue_with_google_color_variant
continue_with_google_position_variant
login_passwordless_variant
```

### Experiment Data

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

## 🏷️ Beacon System (Tracking)

### Beacon Types

| Beacon | Purpose |
|--------|---------|
| `BeaconBanner` | Main banner |
| `BeaconBottomSheet` | Bottom sheet |
| `BeaconId` | Unique identifier |
| `BeaconActionItemId` | Action ID |
| `android_beacon` | Native Android beacon |

### Beacon System Fields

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

### Beacon Events

| Event | Purpose |
|-------|---------|
| `customer_center_impression` | Customer center impression |
| `paywall_impression` | Paywall impression |
| `personality_settings_impression` | Settings impression |
| `task_pause_survey_impression` | Survey impression |

---

## 🛒 Commerce Integration

### Commerce Classes

```java
com.openai.feature.commerce.checkout.*
  ├── CheckoutSheetContainer
  ├── CheckoutSheetContent
  ├── CheckoutViewModel
  ├── PaymentMethod
  └── LeadingIcon$ImageIcon
```

### Shopping Connector

```
connector:connector_openai_shopping
```

### Stripe Integration

```kotlin
// Checkout Flow
CheckoutSheetContent$completeCheckout(
    PaymentSheet$FlowController,
    paymentOption: PaymentOption,
    paymentMethod: PaymentMethod
)
```

### Referenceable Products

```java
ContentReference$Product
openProduct(product: ContentReference$Product, reference: ContentReference)
```

---

## 📋 Conclusions

### 1. Production-Ready Ads System

✅ **Infrastructure exists** (obfuscated but functional)
✅ **Complete tracking system** (impressions, clicks, beacons)
✅ **Feature flags via Statsig** (A/B testing ready)
✅ **Commerce integration** (native checkout)

### 2. Key Fields for Ads

| Field | Status |
|-------|--------|
| `ads_content` | ✅ Present |
| `bazaar_content` | ✅ Present |
| `bazaar_data` | ✅ NEW in V013 |
| `impression_id` | ✅ NEW in V013 |
| `ad_unit_id` | ✅ NEW in V013 |
| `advertiser` | ✅ NEW in V013 |
| `limit_ad_tracking` | ✅ Opt-out available |

### 3. Decision System (Feature Flags)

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

### 4. Analytics Flow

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

## 📁 Analysis Files Created

1. **`CHATGPT_ADS_ANALYSIS.md`** - Complete system analysis (V329)
2. **`DIFF_322_VS_329.md`** - When ads were introduced
3. **`DIFF_329_VS_013.md`** - Evolution to V013
4. **`V013_DETAILED_ANALYSIS.md`** - This document

---

*Analysis performed via DEX inspection, string extraction, and cross-referencing multiple APK versions.*
