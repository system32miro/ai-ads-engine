# 🌐 Discovered Endpoints and APIs - ChatGPT Android V013

**Date**: 2026-01-20

---

## 1. 🎯 OpenAI Endpoints

### Core API
| Endpoint | Purpose | File |
|----------|---------|------|
| `https://api.openai.com/v1` | Main API | `kr0/g.java:154` |
| `https://auth.openai.com` | Authentication | `kr0/g.java:166` |
| `https://auth.openai.com/api/accounts/authorize` | OAuth authorize | `sx/a.java:27` |
| `https://chatgpt.com/connector_platform_oauth_redirect` | OAuth callback | `z20/z0.java:132` |
| `https://help.openai.com/en/articles/9055440` | FAQ/Help | `m90/l0.java:15` |

### A/B Testing (Statsig)
| Endpoint | Purpose | File |
|----------|---------|------|
| `https://ab.chatgpt.com/v1` | Statsig API | `yy/nc.java:26` |
| `https://ab.chatgpt.com/v1` | Statsig Events | `yy/nc.java:26` |

### Assets
| Endpoint | Purpose | File |
|----------|---------|------|
| `https://persistent.oaistatic.com/image-gen/nux.030F7330.mov` | NUX Video | `yy/b1.java:8` |

---

## 2. 💳 Payment Services

### Stripe
| Endpoint | Purpose | File |
|----------|---------|------|
| `https://api.stripe.com/v1/` | Stripe API | `ns/h.java:158` |
| `https://q.stripe.com` | Stripe Analytics | `no0/b.java:34` |
| `https://r.stripe.com/0` | Stripe Radar | `no0/g.java:106` |

### RevenueCat
```java
// Configuration errors reveal RevenueCat usage
"https://errors.rev.cat/configuring-sdk"
"https://errors.rev.cat/finishTransactions"
```

---

## 3. 🔐 Security

### hCaptcha
| Endpoint | Purpose | File |
|----------|---------|------|
| `https://js.hcaptcha.com/1/api.js` | hCaptcha JS | `ou0/c.java:97` |

---

## 4. 📊 Analytics & Tracking

### Statsig SDK
| Endpoint | Purpose | File |
|----------|---------|------|
| `https://prodregistryv2.org/v1/rgstr_e` | Statsig Registry | `cg/l.java:87` |

---

## 5. 🧪 Statsig Configuration (yy/nc.java)

```java
new StatsigOptions(
    "https://ab.chatgpt.com/v1",  // API endpoint
    "https://ab.chatgpt.com/v1",  // Events endpoint
    false,  // disableCurrentPageLogging
    false,  // disableErrorLogging
    false,  // disableAutoMetrics
    0L,     // maxInitWaitTimeMs
    0,      // initTimeoutMs
    false,  // enableDataStore
    0.0d,   // overrideStableID
    str,    // customStableID
    false,  // disableDiagnostics
    null,   // eventQueueMaxSize
    false,  // disableLocalOverrides
    null,   // localMode
    null,   // customURL
    null,   // rulesURL
    null,   // logEventURL
    null,   // downloadConfigSpecsURL
    null,   // initializeValuesURL
    false,  // enableRulesetsSync
    false,  // enableIDListsSync
    null,   // analyticsConfigURL
    null,   // diagnosticsURL
    false,  // fallbackToStatsigAPI
    16776700, // UNKNOWN_FLAG
    null    // customProperties
);
```

### Attributes Sent to Statsig

```java
Map.Entry:
- "client_type" → "android"
- "version_code" → int (build version)
- "auth_status" → "logged_in" | "logged_out"
- "manufacturer" → Build.MANUFACTURER
- "device_tier" → device performance tier
- "tier" → "production" | "staging" | "development"
```

---

## 6. 🔍 Supported Protocols

```java
// mk0/b6.java:57
Valid protocols:
- https://
- http://
- browse://     // Custom browser protocol
- file://
- content://
- sandbox:      // Sandbox protocol
- code:         // Code execution
- tel:          // Phone calls
- sms:          // SMS
- smsto:        // SMS to
- mailto:       // Email
```

---

## 7. 📱 App Identifiers

```java
// Package name
"com.openai.chatgpt"

// OAuth scheme (lowercase required)
"com.openai.chatgpt"
```

---

## 8. 🎯 Network Architecture Diagram

```
┌──────────────────────────────────────────────────────────────────┐
│                    CHATGPT ANDROID NETWORK ARCHITECTURE          │
├──────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌─────────────┐                                                 │
│  │ Android App │                                                 │
│  │   v1.2026.  │                                                 │
│  │     013     │                                                 │
│  └──────┬──────┘                                                 │
│         │                                                        │
│         ├──────────────────┬─────────────────┬──────────────────┐│
│         ▼                  ▼                 ▼                  ││
│  ┌─────────────┐    ┌─────────────┐   ┌─────────────┐          ││
│  │   OpenAI    │    │   Statsig   │   │  Payments   │          ││
│  │   Backend   │    │  A/B Test   │   │             │          ││
│  ├─────────────┤    ├─────────────┤   ├─────────────┤          ││
│  │api.openai   │    │ab.chatgpt   │   │ Stripe      │          ││
│  │  .com/v1    │    │  .com/v1    │   │ RevenueCat  │          ││
│  │             │    │             │   │             │          ││
│  │auth.openai  │    │Experiments  │   │Subscriptions│          ││
│  │  .com       │    │Feature Flags│   │Payments     │          ││
│  └─────────────┘    └─────────────┘   └─────────────┘          ││
│         │                  │                 │                  ││
│         │                  │                 │                  ││
│         ▼                  ▼                 ▼                  ││
│  ┌──────────────────────────────────────────────────────────┐  ││
│  │                     USER DATA FLOW                        │  ││
│  │                                                           │  ││
│  │  Conversations ← API → BazaarContent (Ads) → Analytics   │  ││
│  │                                                           │  ││
│  └──────────────────────────────────────────────────────────┘  ││
│                                                                  │
│  ┌─────────────┐    ┌─────────────┐   ┌─────────────┐          ││
│  │   Security  │    │   Assets    │   │  Analytics  │          ││
│  ├─────────────┤    ├─────────────┤   ├─────────────┤          ││
│  │ hCaptcha    │    │oaistatic.com│   │Sentry       │          ││
│  │             │    │             │   │Datadog (RUM)│          ││
│  └─────────────┘    └─────────────┘   └─────────────┘          ││
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

---

## 9. 🔐 Security and Authentication

### OAuth Flow
1. App initiates OAuth via `auth.openai.com/api/accounts/authorize`
2. User authenticates (Google, Apple, Email)
3. Redirect to `com.openai.chatgpt://` (deep link)
4. App receives token and authenticates with `api.openai.com/v1`

### Tokens
- `audience`: `https://api.openai.com/v1`
- `scope`: Dynamically defined
- Auth header: Bearer token

---

## 10. 📈 Complete Stack

| Layer | Technology |
|-------|------------|
| **A/B Testing** | Statsig SDK |
| **Analytics** | Datadog RUM, Sentry |
| **Payments** | Stripe, RevenueCat |
| **Auth** | OAuth 2.0, Auth0-style |
| **Security** | hCaptcha |
| **Network** | OkHttp |
| **Serialization** | Kotlin Serialization |
| **UI** | Jetpack Compose |

---

*Endpoints extracted via static analysis of APK v1.2026.013*
