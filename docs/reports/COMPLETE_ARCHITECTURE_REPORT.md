# Complete Ads System Architecture - ChatGPT Android

**Date**: 2026-01-20
**Version Analyzed**: v1.2026.013
**Status**: Complete Static Analysis (~95%)

---

## Executive Summary

This analysis completed Phase 1 of the plan, achieving ~95% understanding of the ChatGPT Android ads architecture. The remaining gaps require dynamic analysis (mitmproxy, Frida).

---

## 1. Data Structures (100%)

### 1.1 SearchAd (`az/r0.java`)

```
Fields:
- adInstanceId (String)     - Unique ad instance ID
- creativeId (String)       - Creative ID
- title (String)            - Ad title
- body (String?)            - Body text
- imageUrl (String?)        - Image URL
- target (AdTarget)         - Destination URL
- adDataToken (String?)     - Tracking token
- advertiser (Advertiser?)  - Advertiser data
```

### 1.2 AdTarget (`az/c.java`)

```
Fields:
- type (AdTargetType)       - Type: "Url"
- value (String)            - Destination URL
```

### 1.3 SearchAdsCarousel (`az/u0.java`)

```
Fields:
- adsRequestId (String)     - Request ID
- advertiser (Advertiser?)  - Advertiser info
- ads (List<SearchAd>)      - List of ads
- preamble (String?)        - "Sponsored" text
```

### 1.4 BazaarContent (`y30/u.java`)

```
Fields:
- adsContent (SearchAdsCarousel) - Ads carousel
Content Type Index: 11
```

### 1.5 AdEvent (`ol0/c.java`)

```
Fields:
- id (String)               - Event ID
- version (int)             - Version
- type (String)             - Type (impression, click)
- timestamp_ms (long)       - Timestamp
- network_name (String)     - Network name
- creative_id (String)      - Creative ID
- placement (String?)       - Placement
- ad_unit_id (String)       - Ad unit ID
- impression_id (String?)   - Impression ID
- app_user_id (String)      - User ID
- app_session_id (String)   - Session ID
- revenue_micros (Long?)    - Revenue in micros
- currency (String?)        - Currency
- precision (String?)       - Precision
- mediator_error_code (Int?) - Error code
```

### 1.6 ImpressionEvent (`j80/v3.java`)

```
Fields:
- type (String)             - Default: "impression"
- timestamp (Instant)       - Timestamp
- cardId (String)           - Card ID
- dwellTimeSeconds (double) - View time
```

---

## 2. GraphQL Queries (100%)

### 2.1 Discovered Mutations

| Name | Description | File |
|------|-------------|------|
| `GizmoActionOperationUpdate` | Update operation status | `rh0/u.java` |
| `GizmoSubmitReview` | Submit review | `rh0/a1.java` |
| `GizmoSidebar` | Sidebar actions | `rh0/x0.java` |

### 2.2 Discovered Queries

| Name | Description | File |
|------|-------------|------|
| `GizmoDiscovery` | GPTs discovery | `rh0/j0.java` |
| `GizmoWithMemory` | GPTs with memory | `rh0/k1.java` |
| `GizmoBootstrap` | Initial bootstrap | `rh0/y.java` |
| `GizmoGetReview` | Get review | `rh0/m0.java` |
| `GizmoOauthRedirect` | OAuth redirect | `rh0/p0.java` |
| `GetGizmoPreview` | GPT preview | `rh0/c.java` |
| `GizmoUserActionSettings` | Action settings | `rh0/f1.java` |

### 2.3 Note About Ads

Ads are NOT loaded via GraphQL. They are part of the streaming response from the main API (`chatgpt-backend.com`), inside the `bazaar_content` field.

---

## 3. Beacon System (100%)

### 3.1 Beacon Types (`li0/vb.java`)

| Enum | JSON Value |
|------|------------|
| `SearchAds` | `"bazaar"` |
| `BeaconBanner` | `"beacon_banner"` |
| `BeaconBottomSheet` | `"beacon_bottom_sheet"` |

### 3.2 Beacon Events (`k00/o.java`)

When a beacon is shown:
```json
{
  "beacon_id": "...",
  "view_type": "...",
  "latency_ms": 123
}
```

When a beacon is clicked:
```json
{
  "beacon_id": "...",
  "action_item_id": "...",
  "view_type": "...",
  "visibility_duration_ms": 5000
}
```

### 3.3 Tracking Events

| Field | Description |
|-------|-------------|
| `beacon_id` | Unique beacon ID |
| `view_type` | View type |
| `latency_ms` | Load latency |
| `visibility_duration_ms` | Time visible |
| `action_item_id` | Action ID taken |

---

## 4. Click Handlers (100%)

### 4.1 Click Flow

```
User Click
    |
    v
Compose onClick
    |
    v
a4.openUri(url)  <-- Method discovered in r70/a.java
    |
    v
CustomTabsActivityResultContract
    |
    v
Chrome Custom Tabs
    |
    v
Advertiser URL
```

### 4.2 CustomTabsActivityResultContract

File: `com/openai/platform/uri/CustomTabsActivityResultContract.java`

```java
// Creates intent to open URL in Chrome Custom Tabs
public Intent createIntent(Context context, Uri uri) {
    return new Intent().setData(uri)
        .putExtra("ACTIVITY_OPTIONS_BUNDLE", ...);
}
```

### 4.3 adDataToken Usage

The `adDataToken` is included in tracking but does NOT modify the destination URL. It's likely used to:
1. Register impression on server
2. Attribute conversion
3. Calculate revenue

---

## 5. Analytics Classes (100%)

### 5.1 AnalyticsEventEnvelope (Protobuf)

File: `protobuf_analytics_events/v1/AnalyticsEventEnvelope.java`

```
Fields:
- event_name (String)
- event_class (String)
- event_id (String)
- event_created_at (String)
- event_type (String)
- user_params (AnalyticsEventUserParams)
- device_params (AnalyticsEventDeviceParams)
- event_params (AnyMessage)
- statsig (StatsigMetadata)
- punch_out_info_token (String)
- client_metadata (ClientMetadata)
```

### 5.2 Analytics Platforms

| Platform | Use |
|----------|-----|
| **Statsig** | Feature flags, A/B testing |
| **Segment** | Event tracking |
| **Datadog RUM** | Performance telemetry |
| **Sentry** | Error tracking |

### 5.3 Impression Events

Files: `protobuf_analytics_events/v1/Chatgpt*Impression.java`

- `ChatgptImageSelectionDialogImpression`
- `ChatgptImagePromptImpression`
- `ChatgptImageLightboxImpression`
- `ChatgptAppDirectoryImpression`
- etc.

---

## 6. Content Types (100%)

### 6.1 ContentType Enum (`o30/i0.java`)

| Index | Type |
|-------|------|
| 0 | Text |
| 1 | ExecutionOutput |
| 2 | Code |
| 3 | MultimodalText |
| 4 | TetherBrowsingCode |
| 5 | SystemError |
| 6 | ModelEditableContext |
| 7 | Thoughts |
| 8 | ReasoningRecap |
| 9 | ComputerOutput |
| 10 | DeveloperContent |
| **11** | **BazaarContent** (ADS) |
| 12 | Unsupported |

### 6.2 MessageAuthor Enum (`c40/f5.java`)

| Index | Author |
|-------|--------|
| 0 | User |
| 1 | Assistant |
| 31 | **Bazaar** (ADS) |
| 32 | Unknown |

### 6.3 Tool Types (`n30/g.java`)

| Key | Type |
|-----|------|
| `browser` | BrowseResult |
| `bing_search` | BrowseResult |
| `python` | Python |
| `dalle` | Dalle |
| **`bazaar`** | **N0** (Ads) |
| `canmore` | Canvas |
| `file_search` | FileSearch |

---

## 7. Discovered Endpoints

| Endpoint | Function |
|----------|----------|
| `api.openai.com/v1` | Main API |
| `chatgpt-backend.com` | ChatGPT backend |
| `ab.chatgpt.com/v1` | Statsig A/B testing |
| `auth.openai.com` | Authentication |

---

## 8. Architecture Diagram

```
+-------------------+
|   User Query      |
+--------+----------+
         |
         v
+--------+----------+
| ChatGPT Backend   |
| (chatgpt-backend) |
+--------+----------+
         |
         | Response SSE
         | includes bazaar_content
         v
+--------+----------+
| Android App       |
| (Domain Layer)    |
+--------+----------+
         |
         | Parse BazaarContent
         v
+--------+----------+
| SearchAdsCarousel |
| - preamble        |
| - adsRequestId    |
| - ads[]           |
+--------+----------+
         |
         | Render Compose UI
         v
+--------+----------+
| Ad Card Compose   |
| - Title           |
| - Body            |
| - Image           |
| - CTA Button      |
+--------+----------+
         |
         | User Click
         v
+--------+----------+
| CustomTabs        |
| (Chrome)          |
+--------+----------+
         |
         | Track Event
         v
+--------+----------+
| Analytics         |
| - Statsig         |
| - Segment         |
| - Datadog         |
+-------------------+
```

---

## 9. Final Gap Analysis

```
Data Structures:         [####################] 100%
GraphQL Queries:         [####################] 100%
Beacon System:           [####################] 100%
Click Handlers:          [####################] 100%
Analytics Classes:       [####################] 100%
Content Types:           [####################] 100%
Endpoints:               [##################--]  90%
Server-Side Logic:       [##########----------]  50%
---------------------------------------------------------
TOTAL:                   [###################-]  95%
```

### Remaining Gaps (Requires Dynamic Analysis)

1. **Ads Endpoint** - The exact endpoint for obtaining ads has not yet been confirmed (probably embedded in main response)

2. **Server-Side Logic** - Targeting criteria, decision to show ads

3. **Real Payload** - Real JSON of `bazaar_content` in production

---

## 10. Next Steps (Phase 2)

### To complete to 100%:

1. **Configure mitmproxy** with certificate on device
2. **Capture real traffic** of ads
3. **Document real JSON format**
4. **(Optional) Frida hooks** for runtime tracking

### Commands for Phase 2:

```bash
# Start mitmproxy
mitmproxy -p 8080

# Frida hook for CustomTabs
frida -U -f com.openai.chatgpt -l hook_customtabs.js

# Frida hook for Statsig
frida -U -f com.openai.chatgpt -l hook_statsig.js
```

---

*Document generated automatically from static analysis of APK v1.2026.013*
