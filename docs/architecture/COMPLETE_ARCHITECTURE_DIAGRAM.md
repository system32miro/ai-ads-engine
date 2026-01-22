# 🏗️ Complete OpenAI Ads Architecture - Deep Technical Diagram

**Generated from reverse engineering ChatGPT Android v1.2026.013**  
**Date**: 2026-01-20

---

## Complete End-to-End Architecture

```mermaid
---
title: OpenAI ChatGPT Ads System - Complete Architecture
---
flowchart TB
    subgraph UserDevice["📱 USER DEVICE"]
        direction TB
        User["👤 User<br/>Tier: Free/Go<br/>Geo: US"]
        
        subgraph AndroidApp["ChatGPT Android App v1.2026.013"]
            direction TB
            
            subgraph UILayer["🎨 Presentation Layer"]
                ComposeUI["Jetpack Compose UI<br/>Material Design 3"]
                MessageList["Conversation List"]
                BazaarCard["BazaarContent Card<br/>u50/j5.java"]
                CarouselView["Horizontal Carousel<br/>CarouselLayoutManager"]
            end
            
            subgraph DomainLayer["💼 Domain Layer"]
                direction LR
                SearchAdModel["SearchAd Domain<br/>az.r0"]
                CarouselModel["SearchAdsCarousel<br/>az.u0"]
                AdvertiserModel["Advertiser<br/>az.k"]
                BazaarContent["BazaarContent<br/>y30.u"]
            end
            
            subgraph DataLayer["💾 Data Layer"]
                direction TB
                
                subgraph Apollo["Apollo GraphQL v4.3.3"]
                    ApolloClient["ApolloClient<br/>lg/i.java"]
                    QueryBuilder["Query Builder<br/>uf/b.java"]
                    GraphQLCache["Normalized Cache"]
                end
                
                subgraph Network["OkHttp Network"]
                    OkHttpClient["OkHttpClient<br/>Interceptors"]
                    CustomTabs["CustomTabs<br/>ActivityResult"]
                end
                
                subgraph LocalDB["SQLite - Calpico"]
                    MsgTable["DBCalpicoMessageRecord"]
                    ChunkTable["DBCalpicoMessageChunk"]
                    RoomsCache["DBCalpicoRoomsCache"]
                end
            end
            
            subgraph SDK["📦 Third-Party SDKs"]
                direction LR
                StatsigSDK["Statsig SDK<br/>yy/kc.java<br/>Feature Gates"]
                DatadogRUM["Datadog RUM<br/>Analytics"]
                SentrySDK["Sentry<br/>Error Tracking"]
            end
            
            subgraph Tracking["📊 Analytics & Tracking"]
                direction TB
                BeaconSystem["Beacon System<br/>li0/vb.java"]
                ImpressionEvent["ImpressionEvent<br/>j80/v3.java"]
                AdEvent["AdEvent<br/>ol0/a.java<br/>revenue_micros"]
            end
        end
    end
    
    subgraph CloudInfra["☁️ OPENAI CLOUD INFRASTRUCTURE"]
        direction TB
        
        subgraph APIGateway["🌐 API Gateway"]
            LoadBalancer["Load Balancer"]
            RateLimit["Rate Limiter"]
            AuthN["Authentication"]
        end
        
        subgraph BackendServices["🔧 Backend Services"]
            direction TB
            
            subgraph ConvService["Conversation Service"]
                ConvAPI["GraphQL API<br/>api.openai.com/v1"]
                MessageProc["Message Processor"]
                ContentAssembler["Content Assembler"]
            end
            
            subgraph SearchService["Search Service"]
                SearchTool["search_tool trigger"]
                BingSearch["bing_search integration"]
                WebCrawler["Web Crawler"]
            end
            
            subgraph AdsOrchestrator["🎯 Ads Orchestration"]
                direction LR
                AdsDecision["Ads Decision Engine"]
                TargetEngine["Targeting Engine<br/>User Tier<br/>Geography<br/>Context"]
                BudgetPacer["Budget Pacer"]
            end
            
            subgraph AdServing["📢 Ad Serving"]
                direction TB
                AdMatcher["Ad Matching<br/>Query Analysis<br/>Semantic Match"]
                AdRanker["Ad Ranker<br/>Relevance Score<br/>Bid Priority"]
                AdAssembler["Ad Assembler<br/>Creates bazaar_content"]
            end
        end
        
        subgraph ABTesting["🎛️ A/B Testing - Statsig"]
            StatsigAPI["Statsig API<br/>ab.chatgpt.com/v1"]
            FeatureGates["Feature Gates<br/>android_beacon<br/>yy.z3.f74168i"]
            Experiments["Experiments<br/>60+ flags"]
            TierMapping["User Segmentation<br/>device_tier<br/>auth_status"]
        end
        
        subgraph AdPlatform["💰 Ad Platform"]
            direction TB
            
            subgraph Inventory["Ad Inventory"]
                Campaigns["Active Campaigns"]
                Creatives["Ad Creatives<br/>Title, Body, Image"]
                Advertisers["Advertisers<br/>id, name, url"]
            end
            
            subgraph Bidding["RTB Engine"]
                AuctionEngine["Auction Engine"]
                BidEvaluator["Bid Evaluator"]
                BudgetManager["Budget Manager"]
            end
        end
        
        subgraph AnalyticsPlatform["📈 Analytics Platform"]
            direction TB
            EventIngestion["Event Ingestion<br/>Kafka/Kinesis"]
            ImpressionDB["Impressions DB<br/>impression_id<br/>ad_unit_id"]
            ClickDB["Clicks DB<br/>adDataToken<br/>attribution"]
            ConversionDB["Conversions DB"]
            ReportingAPI["Reporting API<br/>Advertiser Dashboard"]
        end
        
        subgraph DataWarehouse["🗄️ Data Warehouse"]
            ClickstreamData["Clickstream Data"]
            UserProfiles["User Profiles"]
            MLModels["ML Models<br/>CTR Prediction<br/>Relevance"]
        end
    end
    
    subgraph ExternalServices["🌍 EXTERNAL SERVICES"]
        direction LR
        StripeAPI["Stripe API<br/>Payments<br/>api.stripe.com"]
        RevenueCat["RevenueCat<br/>Subscriptions"]
        hCaptcha["hCaptcha<br/>Bot Protection<br/>js.hcaptcha.com"]
    end
    
    %% User Flow
    User -->|"Query: 'Best laptop?'"| ComposeUI
    ComposeUI --> MessageList
    MessageList --> ApolloClient
    
    %% Network Call
    ApolloClient -->|"GraphQL Query"| LoadBalancer
    LoadBalancer --> RateLimit
    RateLimit --> AuthN
    AuthN --> ConvAPI
    
    %% Search Trigger
    ConvAPI --> MessageProc
    MessageProc -->|"Detects search intent"| SearchTool
    SearchTool --> BingSearch
    
    %% Statsig Check
    MessageProc -->|"Check eligibility"| StatsigAPI
    StatsigAPI --> FeatureGates
    FeatureGates -->|"check_gate(android_beacon)"| TierMapping
    TierMapping -->|"Free tier + US + Flag ON"| AdsDecision
    
    %% Ad Serving Flow
    AdsDecision -->|"Serve ads"| AdMatcher
    BingSearch -->|"Query context"| AdMatcher
    AdMatcher --> AdRanker
    AdRanker --> Inventory
    Inventory --> AuctionEngine
    AuctionEngine --> BidEvaluator
    BidEvaluator --> AdAssembler
    
    %% Response Assembly
    AdAssembler -->|"bazaar_content JSON"| ContentAssembler
    BingSearch -->|"Search results"| ContentAssembler
    ContentAssembler -->|"Complete Response"| ConvAPI
    ConvAPI -->|"Response + Ads"| ApolloClient
    
    %% Client Processing
    ApolloClient --> GraphQLCache
    GraphQLCache -->|"Transform API→Domain"| SearchAdModel
    SearchAdModel --> CarouselModel
    CarouselModel --> BazaarContent
    BazaarContent --> BazaarCard
    BazaarCard --> CarouselView
    
    %% Tracking - Impression
    CarouselView -->|"onViewable()"| BeaconSystem
    BeaconSystem --> ImpressionEvent
    ImpressionEvent -->|"Send to backend"| EventIngestion
    EventIngestion --> ImpressionDB
    ImpressionDB --> ReportingAPI
    
    %% Click Flow
    User -->|"Clicks Ad"| CarouselView
    CarouselView -->|"target.value URL"| CustomTabs
    CarouselView --> AdEvent
    AdEvent -->|"adDataToken<br/>ad_unit_id<br/>revenue_micros"| EventIngestion
    EventIngestion --> ClickDB
    ClickDB --> ConversionDB
    ConversionDB --> MLModels
    
    %% External Integrations
    CustomTabs -->|"Opens advertiser URL"| User
    
    %% Analytics Loop
    DatadogRUM -->|"RUM metrics"| EventIngestion
    SentrySDK -->|"Errors"| EventIngestion
    
    %% Persistence
    BazaarContent -.->|"Cache locally"| MsgTable
    GraphQLCache -.->|"Persist"| LocalDB
    
    %% Payment Flow (if shopping connector)
    CustomTabs -.->|"Purchase flow"| StripeAPI
    
    style UserDevice fill:#e1f5ff
    style CloudInfra fill:#fff4e6
    style ExternalServices fill:#f3e5f5
    style AdsOrchestrator fill:#ffebee
    style AdServing fill:#e8f5e9
    style ABTesting fill:#fff9c4
    style AnalyticsPlatform fill:#e0f2f1
```

---

## Data Flow Sequence Diagram

```mermaid
---
title: Complete Ads Data Flow - Detailed Sequence
---
sequenceDiagram
    autonumber
    
    participant U as 👤 User
    participant UI as Compose UI
    participant VM as ViewModel
    participant Apollo as Apollo Client
    participant Stats as Statsig SDK
    participant LB as Load Balancer
    participant Auth as Auth Service
    participant Conv as Conversation API
    participant Search as Search Service
    participant Ads as Ads Engine
    participant Inv as Ad Inventory
    participant Beacon as Beacon System
    participant Analytics as Analytics DB
    
    %% Initial Request
    U->>UI: Enters query: "Best laptop 2026"
    UI->>VM: submitMessage()
    VM->>Apollo: executeQuery(ConversationQuery)
    Apollo->>LB: GraphQL Request
    LB->>Auth: Validate JWT
    Auth-->>LB: ✓ Authenticated
    LB->>Conv: Forward request
    
    %% Conversation Processing
    Conv->>Conv: Parse message
    Conv->>Search: Detect search intent
    Search-->>Conv: search_tool triggered
    
    %% Statsig Check
    Conv->>Stats: checkGate("android_beacon")
    Stats->>Stats: Evaluate user:<br/>- tier: FREE<br/>- country: US<br/>- device_tier: HIGH
    Stats-->>Conv: Gate: OPEN ✓
    
    %% Ad Serving Decision
    Conv->>Ads: Request ads for query
    Ads->>Ads: Analyze query semantics
    Ads->>Inv: Match relevant ads
    Inv->>Inv: Run auction:<br/>- Relevance score<br/>- Bid amount<br/>- Budget available
    Inv-->>Ads: Winner ads [3]
    
    %% Ad Assembly
    Ads->>Ads: Create bazaar_content:<br/>- adsRequestId: uuid<br/>- preamble: "Sponsored"<br/>- ads: [{...}, {...}, {...}]
    
    %% Response
    Search-->>Conv: Search results
    Ads-->>Conv: bazaar_content
    Conv->>Conv: Assemble response:<br/>Message.content[] = [<br/>  Text("Here are..."),<br/>  BazaarContent({ads}),<br/>  Product(...)<br/>]
    Conv-->>LB: Complete response
    LB-->>Apollo: GraphQL response
    
    %% Client Processing
    Apollo->>Apollo: Parse response
    Apollo->>Apollo: Transform API → Domain<br/>(az.h0 → az.r0)
    Apollo-->>VM: MessageUpdate
    VM->>UI: Render message
    
    %% UI Rendering
    UI->>UI: Detect BazaarContent
    UI->>UI: Render SearchAdsCarousel
    UI->>UI: Display 3 ad cards
    
    %% Impression Tracking
    UI->>Beacon: onViewable(adInstanceId)
    Beacon->>Beacon: Create ImpressionEvent:<br/>- impression_id: uuid<br/>- ad_unit_id: slot-123<br/>- timestamp_ms<br/>- context_id
    Beacon->>Analytics: POST /events/impression
    Analytics-->>Beacon: ✓ Logged
    
    %% User Interaction
    U->>UI: Clicks ad card #2
    UI->>Beacon: onClick(adInstanceId, adDataToken)
    Beacon->>Beacon: Create AdEvent:<br/>- impression_id (same)<br/>- ad_unit_id<br/>- adDataToken<br/>- revenue_micros<br/>- network_name
    Beacon->>Analytics: POST /events/click
    Analytics->>Analytics: Attribute click to impression
    Analytics-->>Beacon: ✓ Logged
    
    %% Navigate
    UI->>UI: Open CustomTabs
    UI->>U: Shows advertiser website
    
    %% Analytics Processing
    Analytics->>Analytics: Process events:<br/>1. Calculate CTR<br/>2. Update ML models<br/>3. Bill advertiser<br/>4. Generate reports
```

---

## Data Model - Complete Schema

```mermaid
---
title: Complete Ads Data Model
---
classDiagram
    direction TB
    
    class Message {
        +String id
        +String author_role
        +Int create_time
        +Content[] content
        +Metadata metadata
    }
    
    class Content {
        <<abstract>>
        +String content_type
    }
    
    class TextContent {
        +String text
    }
    
    class BazaarContent {
        +BazaarContentResult result
        +String messageId
        getKey() String
    }
    
    class BazaarContentResult {
        +SearchAdsCarousel carousel
        +AdsDebugInfo debugInfo
    }
    
    class SearchAdsCarousel {
        +String adsRequestId
        +Advertiser advertiser
        +SearchAd[] ads
        +String preamble
    }
    
    class SearchAd {
        +String adInstanceId
        +String creativeId
        +String title
        +String body
        +String imageUrl
        +AdTarget target
        +String adDataToken
        +Advertiser advertiser
    }
    
    class Advertiser {
        +String id
        +String name
        +String url
        +String faviconUrl
    }
    
    class AdTarget {
        +AdTargetType type
        +String value
    }
    
    class AdTargetType {
        <<enumeration>>
        Url
    }
    
    class AdsDebugInfo {
        +Map~String,Any~ data
    }
    
    class ImpressionEvent {
        +String impression_id
        +String type
        +Long timestamp_ms
        +String context_id
        +Float revenue
        +Int score
    }
    
    class AdEvent {
        +String id
        +Int version
        +String type
        +Long timestamp_ms
        +String network_name
        +String placement
        +String ad_unit_id
        +String impression_id
        +String app_user_id
        +String app_session_id
        +Long revenue_micros
        +String currency
    }
    
    class BeaconBannerInfo {
        +String id
        +String title
        +String body
        +String cta_text
        +String cta_url
        +Int max_impressions
        +Bool limit_one_per_day
    }
    
    Message "1" *-- "*" Content
    Content <|-- TextContent
    Content <|-- BazaarContent
    BazaarContent "1" *-- "1" BazaarContentResult
    BazaarContentResult "1" *-- "1" SearchAdsCarousel
    BazaarContentResult "1" *-- "0..1" AdsDebugInfo
    SearchAdsCarousel "1" *-- "*" SearchAd
    SearchAdsCarousel "1" *-- "0..1" Advertiser
    SearchAd "1" *-- "1" AdTarget
    SearchAd "1" *-- "1" Advertiser
    AdTarget "1" *-- "1" AdTargetType
    
    note for BazaarContent "Content type index: 11<br/>JSON field: bazaar_content"
    note for AdEvent "Contains revenue_micros<br/>for tracking RPM"
    note for SearchAd "adDataToken used<br/>for server-side tracking"
```

---

## Key Components Map

```mermaid
---
title: Android App Component Map
---
graph TB
    subgraph Package_az["📦 az.* (Ad Data Models)"]
        az_r0["az.r0<br/>SearchAd Domain"]
        az_u0["az.u0<br/>SearchAdsCarousel"]
        az_k["az.k<br/>Advertiser"]
        az_c["az.c<br/>AdTarget"]
        az_o0["az.o0<br/>BazaarContentResult"]
    end
    
    subgraph Package_y30["📦 y30.* (Content Types)"]
        y30_u["y30.u<br/>BazaarContent<br/>@SerialName('bazaar_content')"]
    end
    
    subgraph Package_yy["📦 yy.* (Feature Flags)"]
        yy_kc["yy.kc<br/>Statsig Instance"]
        yy_nc["yy.nc<br/>Statsig Config"]
        yy_m4["yy.m4<br/>Feature Areas<br/>Beacon, Auth, etc."]
        yy_z3["yy.z3.f74168i<br/>Ads Render Flag"]
    end
    
    subgraph Package_lg["📦 lg.* (GraphQL)"]
        lg_i["lg.i<br/>Apollo HTTP Engine"]
    end
    
    subgraph Package_uf["📦 uf.* (GraphQL Utils)"]
        uf_b["uf.b<br/>Query Builder"]
        uf_f["uf.f<br/>HTTP Request"]
    end
    
    subgraph Package_ol0["📦 ol0.* (Analytics)"]
        ol0_a["ol0.a<br/>AdEvent Serializer"]
    end
    
    subgraph Package_j80["📦 j80.* (Tracking)"]
        j80_v3["j80.v3<br/>ImpressionEvent"]
    end
    
    subgraph Package_li0["📦 li0.* (Entry Points)"]
        li0_vb["li0.vb<br/>EntryPointSource<br/>BeaconBanner<br/>BeaconBottomSheet"]
    end
    
    subgraph Package_u50["📦 u50.* (UI)"]
        u50_j5["u50.j5<br/>BazaarContent Renderer"]
    end
    
    subgraph Package_bq["📦 bq.* (Mappers)"]
        bq_de["bq.de<br/>API→Domain Mapper"]
    end
    
    subgraph Package_v30["📦 v30.* (Content Processing)"]
        v30_b["v30.b<br/>Content Assembler<br/>Inserts ads into list"]
    end
    
    y30_u --> az_o0
    az_o0 --> az_u0
    az_u0 --> az_r0
    az_r0 --> az_k
    az_r0 --> az_c
    
    u50_j5 --> yy_z3
    u50_j5 --> y30_u
    
    bq_de --> az_r0
    v30_b --> y30_u
    
    lg_i --> uf_b
    uf_b --> uf_f
    
    ol0_a -.->|"Sends events"| yy_kc
    j80_v3 -.->|"Tracks"| li0_vb
    
    style Package_az fill:#e3f2fd
    style Package_y30 fill:#f3e5f5
    style Package_yy fill:#fff9c4
    style Package_lg fill:#e8f5e9
    style Package_ol0 fill:#ffebee
```

---

## Statsig Integration Detail

```mermaid
---
title: Statsig Feature Flag System
---
flowchart LR
    subgraph App["Android App"]
        Init["App Launch"]
        StatsigInit["Statsig Init<br/>yy.kc"]
        Attributes["Set Attributes:<br/>- client_type: android<br/>- version_code: int<br/>- auth_status: logged_in<br/>- manufacturer: Samsung<br/>- device_tier: high"]
    end
    
    subgraph StatsigCloud["ab.chatgpt.com/v1"]
        FetchConfig["Fetch Configuration"]
        EvaluateGates["Evaluate Gates<br/>30+ areas"]
        ReturnFlags["Return Active Flags"]
    end
    
    subgraph Usage["Usage in Code"]
        CheckGate["checkGate('android_beacon')"]
        GetExperiment["getExperiment('ads_variant')"]
        GetConfig["getConfig('ads_config')"]
    end
    
    subgraph FeatureAreas["Feature Areas (m4.java)"]
        Beacon["Beacon"]
        Auth["Auth"]
        Composer["Composer"]
        Voice["Voice"]
        Subscription["Subscription"]
        More["... 30+ more"]
    end
    
    Init --> StatsigInit
    StatsigInit --> Attributes
    Attributes -->|"POST /v1/initialize"| FetchConfig
    FetchConfig --> EvaluateGates
    EvaluateGates --> ReturnFlags
    ReturnFlags --> CheckGate
    ReturnFlags --> GetExperiment
    ReturnFlags --> GetConfig
    
    CheckGate --> FeatureAreas
    
    style App fill:#e3f2fd
    style StatsigCloud fill:#fff9c4
    style Usage fill:#e8f5e9
```

---

*Generated from deep reverse engineering analysis of ChatGPT Android v1.2026.013*
