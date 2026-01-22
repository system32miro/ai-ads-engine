# 🌐 Endpoints e APIs Descobertos - ChatGPT Android V013

**Data**: 2026-01-20

---

## 1. 🎯 OpenAI Endpoints

### Core API
| Endpoint | Propósito | Ficheiro |
|----------|-----------|----------|
| `https://api.openai.com/v1` | API principal | `kr0/g.java:154` |
| `https://auth.openai.com` | Autenticação | `kr0/g.java:166` |
| `https://auth.openai.com/api/accounts/authorize` | OAuth authorize | `sx/a.java:27` |
| `https://chatgpt.com/connector_platform_oauth_redirect` | OAuth callback | `z20/z0.java:132` |
| `https://help.openai.com/en/articles/9055440` | FAQ/Help | `m90/l0.java:15` |

### A/B Testing (Statsig)
| Endpoint | Propósito | Ficheiro |
|----------|-----------|----------|
| `https://ab.chatgpt.com/v1` | Statsig API | `yy/nc.java:26` |
| `https://ab.chatgpt.com/v1` | Statsig Events | `yy/nc.java:26` |

### Assets
| Endpoint | Propósito | Ficheiro |
|----------|-----------|----------|
| `https://persistent.oaistatic.com/image-gen/nux.030F7330.mov` | Video NUX | `yy/b1.java:8` |

---

## 2. 💳 Serviços de Pagamento

### Stripe
| Endpoint | Propósito | Ficheiro |
|----------|-----------|----------|
| `https://api.stripe.com/v1/` | Stripe API | `ns/h.java:158` |
| `https://q.stripe.com` | Stripe Analytics | `no0/b.java:34` |
| `https://r.stripe.com/0` | Stripe Radar | `no0/g.java:106` |

### RevenueCat
```java
// Erros de configuração revelam uso do RevenueCat
"https://errors.rev.cat/configuring-sdk"
"https://errors.rev.cat/finishTransactions"
```

---

## 3. 🔐 Segurança

### hCaptcha
| Endpoint | Propósito | Ficheiro |
|----------|-----------|----------|
| `https://js.hcaptcha.com/1/api.js` | hCaptcha JS | `ou0/c.java:97` |

---

## 4. 📊 Analytics & Tracking

### Statsig SDK
| Endpoint | Propósito | Ficheiro |
|----------|-----------|----------|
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

### Atributos Enviados ao Statsig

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

## 6. 🔍 Protocolos Suportados

```java
// mk0/b6.java:57
Protocolos válidos:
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

## 7. 📱 Identificadores de App

```java
// Package name
"com.openai.chatgpt"

// OAuth scheme (lowercase required)
"com.openai.chatgpt"
```

---

## 8. 🎯 Diagrama de Arquitetura de Rede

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

## 9. 🔐 Segurança e Autenticação

### OAuth Flow
1. App inicia OAuth via `auth.openai.com/api/accounts/authorize`
2. User autentica (Google, Apple, Email)
3. Redirect para `com.openai.chatgpt://` (deep link)
4. App recebe token e autentica com `api.openai.com/v1`

### Tokens
- `audience`: `https://api.openai.com/v1`
- `scope`: Definido dinamicamente
- Auth header: Bearer token

---

## 10. 📈 Stack Completa

| Camada | Tecnologia |
|--------|------------|
| **A/B Testing** | Statsig SDK |
| **Analytics** | Datadog RUM, Sentry |
| **Payments** | Stripe, RevenueCat |
| **Auth** | OAuth 2.0, Auth0-style |
| **Security** | hCaptcha |
| **Network** | OkHttp |
| **Serialization** | Kotlin Serialization |
| **UI** | Jetpack Compose |

---

*Endpoints extraídos via análise estática do APK v1.2026.013*
