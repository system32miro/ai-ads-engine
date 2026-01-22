# 🏗️ OpenAI ChatGPT Ads Architecture - Diagramas

**Gerado a partir de engenharia reversa do APK Android**  
**Data**: 2026-01-20

---

## 1. Arquitetura Geral

```mermaid
---
title: OpenAI ChatGPT Ads Architecture
---
flowchart TB
    subgraph User["👤 User"]
        Query["Query: 'Best laptop for coding?'"]
    end

    subgraph ChatGPT["📱 ChatGPT Android App"]
        UI["UI Layer"]
        ContentRenderer["Content Renderer"]
        BazaarContent["BazaarContent Component"]
        SearchAdsCarousel["SearchAdsCarousel View"]
    end

    subgraph Backend["☁️ OpenAI Backend"]
        API["Backend API"]
        SearchTool["search_tool / bing_search"]
        AdsEngine["Ads Matching Engine"]
        AdServer["Ad Server"]
    end

    subgraph FeatureFlags["🎛️ Statsig (A/B Testing)"]
        CheckGate["check_gate()"]
        GetExperiment["get_experiment()"]
        IsUserInExp["is_user_in_experiment()"]
    end

    subgraph Analytics["📊 Analytics & Tracking"]
        Beacons["Beacon System"]
        Impressions["Impression Tracking"]
        Clicks["Click Tracking"]
        EncodedData["EncodedAdData"]
    end

    subgraph Commerce["🛒 Commerce"]
        ProductPage["Product Page"]
        Checkout["Stripe Checkout"]
        Connector["connector_openai_shopping"]
    end

    Query --> UI
    UI --> API
    API --> CheckGate
    CheckGate --> |"Eligible"| SearchTool
    CheckGate --> |"Not Eligible"| API
    SearchTool --> AdsEngine
    AdsEngine --> AdServer
    AdServer --> |"adsContent"| API
    API --> |"Response + Ads"| ContentRenderer
    ContentRenderer --> BazaarContent
    BazaarContent --> SearchAdsCarousel
    SearchAdsCarousel --> |"Impression"| Beacons
    Beacons --> Impressions
    SearchAdsCarousel --> |"Click"| ProductPage
    ProductPage --> Checkout
    Checkout --> Connector
    SearchAdsCarousel --> |"Click"| Clicks
    Clicks --> EncodedData
```

---

## 2. Fluxo de Decisão de Ads

```mermaid
---
title: Ads Decision Flow
---
flowchart TD
    Start["User sends query"] --> SearchCheck{"Uses search_tool?"}
    SearchCheck --> |"No"| NoAds["No ads shown"]
    SearchCheck --> |"Yes"| StatsigCheck{"Statsig check_gate()"}
    
    StatsigCheck --> |"Gate: OFF"| NoAds
    StatsigCheck --> |"Gate: ON"| TierCheck{"User Tier?"}
    
    TierCheck --> |"Plus/Pro/Business"| NoAds
    TierCheck --> |"Free/Go"| CountryCheck{"Country?"}
    
    CountryCheck --> |"Not in rollout"| NoAds
    CountryCheck --> |"US (rollout)"| PercentCheck{"In experiment %?"}
    
    PercentCheck --> |"No"| NoAds
    PercentCheck --> |"Yes"| FetchAds["Fetch SearchAdsCarousel"]
    
    FetchAds --> RenderAds["Render BazaarContent"]
    RenderAds --> TrackImpression["Track Impression"]
```

---

## 3. Estrutura de Dados (Class Diagram)

```mermaid
---
title: Ads Data Model
---
classDiagram
    class BazaarContentWrapper {
        +SearchAdsCarousel adsContent
        +AdsDebugInfo debugInfo
    }
    
    class SearchAdsCarousel {
        +String type
        +String preamble
        +String adsRequestId
        +List~SearchAd~ ads
    }
    
    class SearchAd {
        +String adInstanceId
        +String advertiserId
        +String creativeId
        +String companyName
        +String title
        +String body
        +String imageUrl
        +String faviconUrl
        +AdTarget target
        +EncodedAdData encodedAdData
    }
    
    class AdTarget {
        +String type
        +String value
    }
    
    class EncodedAdData {
        +Int version
        +String payload
    }
    
    class AdsDebugInfo {
        +String type
        +Any data
    }
    
    BazaarContentWrapper --> SearchAdsCarousel
    BazaarContentWrapper --> AdsDebugInfo
    SearchAdsCarousel --> "*" SearchAd
    SearchAd --> AdTarget
    SearchAd --> EncodedAdData
```

---

## 4. Integração na Mensagem

```mermaid
---
title: Message Content Structure
---
flowchart LR
    subgraph Message["💬 Message"]
        direction TB
        Text["Content.Markdown<br/>'Recomendo estes laptops...'"]
        Ads["Content.BazaarContent<br/>🏷️ Patrocinado"]
        Product["Content.Product<br/>Produto referenciado"]
    end
    
    subgraph AdsCarousel["🎠 SearchAdsCarousel"]
        direction LR
        Ad1["🖥️ Dell XPS<br/>$1,299"]
        Ad2["💻 Lenovo<br/>$1,099"]
        Ad3["🖥️ HP Spectre<br/>$1,399"]
    end
    
    Ads --> AdsCarousel
    Ad1 --> Ad2 --> Ad3
```

---

## 5. Sistema de Tracking (Sequence Diagram)

```mermaid
---
title: Analytics & Tracking Flow
---
sequenceDiagram
    participant User
    participant App as ChatGPT App
    participant API as Backend API
    participant Statsig
    participant Beacons as Beacon System
    participant Analytics

    User->>App: Makes query (search trigger)
    App->>API: Send request
    API->>Statsig: Check feature gate
    Statsig-->>API: Gate: ON, Experiment: ads_v1
    API->>API: Fetch relevant ads
    API-->>App: Response + adsContent
    
    App->>App: Render SearchAdsCarousel
    App->>Beacons: Track impression
    Beacons->>Analytics: Log impression_id, advertiser_id
    
    User->>App: Clicks on ad
    App->>Beacons: Track click
    Beacons->>Analytics: Log click + encodedAdData
    App->>App: Open target_url
```

---

## 6. Arquitetura de Sistema Completa

```mermaid
---
title: Complete OpenAI Ads System Architecture
---
flowchart TB
    subgraph Client["📱 Android Client"]
        direction TB
        UI["Jetpack Compose UI"]
        ViewModel["ViewModel"]
        Repository["Ads Repository"]
        ApolloClient["Apollo GraphQL Client"]
        BeaconSDK["Beacon SDK"]
        StatsigSDK["Statsig SDK"]
    end
    
    subgraph Network["🌐 Network Layer"]
        GraphQL["GraphQL Endpoint<br/>/graphql"]
        BackendAPI["Backend API<br/>/backend-api/"]
        ABEndpoint["A/B Testing<br/>ab.chatgpt.com/v1"]
    end
    
    subgraph Backend["☁️ OpenAI Backend"]
        direction TB
        ConversationService["Conversation Service"]
        SearchService["Search Service"]
        AdsService["Ads Service"]
        MatchingEngine["Ad Matching Engine"]
        TargetingService["Targeting Service"]
    end
    
    subgraph AdPlatform["📢 Ad Platform"]
        AdInventory["Ad Inventory"]
        Advertisers["Advertisers"]
        Campaigns["Campaigns"]
        Creatives["Creatives"]
    end
    
    subgraph Analytics["📊 Analytics"]
        ImpressionDB["Impressions DB"]
        ClickDB["Clicks DB"]
        AttributionService["Attribution Service"]
        ReportingDashboard["Reporting Dashboard"]
    end
    
    subgraph Commerce["🛒 Commerce"]
        ShoppingConnector["Shopping Connector"]
        StripeIntegration["Stripe Integration"]
        OrderService["Order Service"]
    end
    
    UI --> ViewModel
    ViewModel --> Repository
    Repository --> ApolloClient
    Repository --> BeaconSDK
    Repository --> StatsigSDK
    
    ApolloClient --> GraphQL
    ApolloClient --> BackendAPI
    StatsigSDK --> ABEndpoint
    
    GraphQL --> ConversationService
    BackendAPI --> SearchService
    SearchService --> AdsService
    AdsService --> MatchingEngine
    MatchingEngine --> TargetingService
    MatchingEngine --> AdPlatform
    
    AdInventory --> Advertisers
    Advertisers --> Campaigns
    Campaigns --> Creatives
    
    BeaconSDK --> ImpressionDB
    BeaconSDK --> ClickDB
    ClickDB --> AttributionService
    AttributionService --> ReportingDashboard
    
    UI --> ShoppingConnector
    ShoppingConnector --> StripeIntegration
    StripeIntegration --> OrderService
```

---

## 7. Timeline de Implementação

```mermaid
---
title: Ads Implementation Timeline
---
timeline
    title ChatGPT Ads Development Timeline
    
    section 2025
        Nov 22 : V322 - Baseline (No Ads)
        Nov 28 : V329 - Ads Infrastructure Added
                : 14 new classes in feature.ads.data
                : BazaarContent introduced
                : SearchAdsCarousel implemented
    
    section 2026
        Jan 16 : OpenAI Official Announcement
                : "Testing ads in US for Free/Go tiers"
        Jan 19 : V013 - Production Ready
                : Classes obfuscated
                : New tracking fields added
                : impression_id, ad_unit_id, advertiser
```

---

## 8. Componentes por Camada

```mermaid
---
title: System Layers
---
flowchart LR
    subgraph Presentation["🎨 Presentation Layer"]
        Compose["Jetpack Compose"]
        Carousel["CarouselLayoutManager"]
        Cards["Ad Cards"]
    end
    
    subgraph Domain["💼 Domain Layer"]
        Models["Data Models"]
        UseCases["Use Cases"]
        Repository2["Repository"]
    end
    
    subgraph Data["💾 Data Layer"]
        API2["API Client"]
        Cache["Local Cache"]
        Prefs["SharedPrefs"]
    end
    
    subgraph External["🌐 External"]
        OpenAI["OpenAI API"]
        Statsig2["Statsig"]
        Stripe2["Stripe"]
    end
    
    Presentation --> Domain
    Domain --> Data
    Data --> External
```

---

## 9. Tipos de Conteúdo na Conversa

```mermaid
---
title: Content Types in Conversation
---
flowchart TB
    Message["Message"] --> ContentTypes
    
    subgraph ContentTypes["Content Types"]
        direction LR
        Markdown["Markdown"]
        Image["Image"]
        Video["Video"]
        Audio["Audio"]
        Charts["Charts"]
        Spreadsheet["Spreadsheet"]
        BazaarContent2["BazaarContent 🆕"]
        Product2["Product"]
        CustomAction["CustomAction"]
    end
    
    BazaarContent2 --> |"Contains"| SearchAdsCarousel2["SearchAdsCarousel"]
    SearchAdsCarousel2 --> Ad1_2["SearchAd 1"]
    SearchAdsCarousel2 --> Ad2_2["SearchAd 2"]
    SearchAdsCarousel2 --> Ad3_2["SearchAd N..."]
```

---

## 10. Fluxo de Checkout (Commerce)

```mermaid
---
title: Commerce Checkout Flow
---
sequenceDiagram
    participant User
    participant App as ChatGPT App
    participant Product as Product Page
    participant Stripe
    participant Order as Order Service

    User->>App: Clicks ad in carousel
    App->>Product: Opens product details
    Product->>User: Shows product info
    
    User->>Product: Clicks "Buy"
    Product->>Stripe: Initialize PaymentSheet
    Stripe->>User: Shows payment form
    
    User->>Stripe: Enters payment info
    Stripe->>Stripe: Process payment
    Stripe-->>Order: Payment confirmed
    Order-->>App: Order created
    App-->>User: Shows confirmation
```

---

## Como Visualizar

Para visualizar estes diagramas, podes:

1. **GitHub/GitLab**: Copiar o ficheiro para um repo - renderizam Mermaid automaticamente
2. **VS Code**: Instalar extensão "Markdown Preview Mermaid Support"
3. **Online**: Usar [mermaid.live](https://mermaid.live) para visualizar/editar
4. **Notion**: Colar código Mermaid diretamente

---

*Diagramas gerados a partir da análise de engenharia reversa do ChatGPT Android APK*
