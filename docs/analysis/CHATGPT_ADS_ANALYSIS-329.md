# 🔍 Análise de Engenharia Reversa: Sistema de Ads no ChatGPT Android

**Versão do APK**: 1.2025.329 (Build 2532228)  
**Package**: com.openai.chatgpt  
**Data de Análise**: 2026-01-19  
**Analyst**: Reverse Engineering via DEX Inspection

---

## 📋 Sumário Executivo

A análise do APK do ChatGPT Android revela uma **infraestrutura de publicidade já implementada** no código, embora provavelmente ainda não ativada para utilizadores. O sistema é denominado internamente **"Search Ads"** e está integrado no fluxo de conversação através de um conceito chamado **"Bazaar"**.

> **Atualização (2026-01-19): evidência verificada nesta build**
>
> - As referências a `com.openai.feature.ads.data.*` aparecem como **serial names** (Kotlinx Serialization), com classes reais **obfuscadas**.
> - Foi possível reconstruir **campos dos modelos** (`ApiSearchAd`, `SearchAd`, `*Carousel`, etc.) a partir dos `SerialDescriptor`s (via `const-string` em `<clinit>`).
> - Endpoints e stack de rede confirmados por strings: **Apollo GraphQL** em `https://android.chat.openai.com/graphql` (com `/graphql/cached`) e serviço de **experimentos/A-B** em `https://ab.chatgpt.com/v1`.

## 📦 Artefactos Analisados (local)

- Bundle original: `com.openai.chatgpt_1.2025.329-2532228_2arch_7dpi_25lang_28d29e1ece69913b2c60fdbd38854556_apkmirror.com.apkm`
- Extração: `chatgpt_1.2025.329_2532228_extracted/base.apk`
- Metadados do bundle: `chatgpt_1.2025.329_2532228_extracted/info.json`
- DEX usados para análise:
  - `dex/classes1.dex` (extraído de `classes.dex`)
  - `dex/classes4.dex` (extraído de `classes4.dex`)
  - `dex/classes5.dex` (extraído de `classes5.dex`)
- Script de inspeção (criado localmente): `dex_inspect.py`

---

## 📰 Contexto Oficial da OpenAI (Janeiro 2026)

### Anúncio Oficial
A OpenAI anunciou em **16 de Janeiro de 2026** os seus planos para publicidade:

> *"AI is reaching a point where everyone can have a personal super-assistant that helps them learn and do almost anything. Who gets access to that level of intelligence will shape whether AI expands opportunity or reinforces the same divides."*

### Planos Confirmados

| Tier | Anúncios | Preço |
|------|----------|-------|
| **Free** | ✅ Sim (em breve) | Gratuito |
| **Go** | ✅ Sim (em breve) | $8 USD/mês |
| **Plus** | ❌ Sem anúncios | Preço atual |
| **Pro** | ❌ Sem anúncios | Preço atual |
| **Business** | ❌ Sem anúncios | Enterprise |
| **Enterprise** | ❌ Sem anúncios | Enterprise |

### Princípios da OpenAI para Anúncios

1. **Respostas Objetivas**: As respostas do ChatGPT serão sempre guiadas pelo que é objetivamente útil, **nunca por publicidade**
2. **Proteção de Dados**: Dados e conversas são protegidos e **nunca vendidos a anunciantes**
3. **Qualidade**: Anúncios verdadeiramente relevantes e de alta qualidade
4. **Controlo do Utilizador**: Possibilidade de desativar personalização

### Timeline
- **Testes nos EUA**: "Nas próximas semanas" (a partir de Jan 2026)
- **Disponibilidade**: Free e Go tiers inicialmente

---

## 🏗️ Arquitetura do Sistema de Anúncios

### Namespace Principal
```
com.openai.feature.ads.data.*
```

### Nota importante (obfuscação)
Nesta build, `com.openai.feature.ads.data.*` **não aparece como descritor de classe** (`Lcom/openai/...;`) dentro dos DEX; aparece como *serial name* do `kotlinx.serialization`. As classes reais estão obfuscadas (ex.: `Lky/z;`, `Lky/l0;`), mas os **campos** podem ser recuperados a partir dos descritores.

### Classes Identificadas

| Classe | Descrição Inferida |
|--------|---------------------|
| `SearchAd` | Representa um anúncio de pesquisa individual |
| `ApiSearchAd` | Versão da API (serialização JSON) do SearchAd |
| `SearchAdsCarousel` | Container de múltiplos anúncios em formato carrossel |
| `ApiSearchAdsCarousel` | Versão da API do carrossel |
| `AdTarget` | Definição do target/público-alvo do anúncio |
| `ApiAdTarget` | Versão da API do AdTarget |
| `AdTargetType` | Enum com tipos de targeting |
| `ApiAdTargetType` | Versão da API do AdTargetType |
| `AdsDebugInfo` | Informação de debug para anúncios |
| `ApiAdsDebugInfo` | Versão da API do debug info |
| `EncodedAdData` | Dados do anúncio codificados (provavelmente para tracking) |
| `ApiEncodedAdData` | Versão da API dos dados codificados |
| `BazaarContentWrapper` | Wrapper que integra anúncios no conteúdo de conversa |
| `ApiBazaarContentWrapper` | Versão da API do wrapper |

---

## 🎯 Modelo de Anúncios: "Search Ads"

### Conceito
Os anúncios são denominados **"Search Ads"** internamente, sugerindo que:
1. São mostrados em resposta a **queries de pesquisa** do utilizador
2. Podem aparecer quando o ChatGPT busca informação na web
3. São contextuais baseados no conteúdo da conversa

### String Encontrada
```
"Search Ads"
"SearchAds"
"SearchAdsContent"
```

### Content Reference
```java
Content.BazaarContent  // Tipo de conteúdo específico para anúncios na conversa
```

---

## 📦 Integração no Sistema de Mensagens

### Fluxo de Dados
```
API Response → ApiSearchAdsCarousel → SearchAdsCarousel → BazaarContentWrapper → Content.BazaarContent → UI Render
```

### Campos JSON Identificados
```json
{
  "ads_content": "...",
  "bazaar_content": "...",
  "encodedAdData": "...",
  "target_url": "..."
}
```

> **Nota (2026-01-19):** nesta build, os nomes **confirmados por descritor** foram `ads_content`, `__debug_info`, `bazaar_content`, `encodedAdData`. Campos como `target_url`/`headline` **não foram confirmados** por esta extração e devem ser tratados como hipótese até ver o payload real.

## ✅ Campos Verificados dos Modelos (via Kotlinx Serialization)

Campos extraídos dos `SerialDescriptor`s em `dex/classes4.dex`:

### `ApiSearchAd`
- `adInstanceId`, `advertiserId`, `creativeId`, `companyName`, `title`, `body`, `imageUrl`, `faviconUrl`, `target`, `encodedAdData`

### `SearchAd`
- `id`, `advertiserId`, `creativeId`, `companyName`, `title`, `body`, `imageUrl`, `faviconUrl`, `target`, `encodedAdData`

### `ApiSearchAdsCarousel`
- `type`, `preamble`, `adsRequestId`, `ads`

### `SearchAdsCarousel`
- `preamble`, `adsRequestId`, `ads`

### `EncodedAdData` / `ApiEncodedAdData`
- `version`, `payload`

### `AdTarget` / `ApiAdTarget`
- `type`, `value`

### `BazaarContentWrapper` / `ApiBazaarContentWrapper`
- `adsContent`, `debugInfo`

### `ApiAdsDebugInfo` / `AdsDebugInfo`
- `type`, `data` (API)
- `data` (local)

### `SearchAdsContent`
- `ads_content`, `__debug_info` (e variante `unknown/Unknown`)

## 🔗 Endpoints Confirmados por Strings

- GraphQL (Apollo): `https://android.chat.openai.com/graphql`
- GraphQL cached: `/graphql/cached` (path)
- Experimentos/A-B: `https://ab.chatgpt.com/v1`
- Backend base URLs também presentes por strings (não implicam ads diretamente):
  - `https://android.chat.openai.com/backend-api/`
  - `https://android.chat.openai.com/backend-anon/`
  - `https://android.chat.openai.com/public-api/`

---

## 🔄 Fluxo Técnico Detalhado: Como os Anúncios Funcionam

### Trigger: Quando os Anúncios Aparecem

Baseado na análise do código, os anúncios são acionados quando o ChatGPT utiliza ferramentas de pesquisa:

| Tool | Trigger |
|------|---------|
| `search_tool` | Pesquisa genérica na web |
| `bing_search` | Pesquisa via Bing |
| `browse` | Navegação de páginas |
| `deep_research` | Research profundo |
| `research_kickoff_tool` | Início de tarefa de research |
| `retrieval` | Recuperação de informação |
| `file_search` | Pesquisa em ficheiros |

### Fluxo de Dados Completo

```
┌─────────────────────────────────────────────────────────────────────────┐
│  1. UTILIZADOR                                                          │
│     └── Faz uma query (ex: "melhor laptop para programação")            │
└───────────────────────────────────────┬─────────────────────────────────┘
                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  2. CHATGPT DECIDE USAR SEARCH                                          │
│     └── Invoca: search_tool / bing_search / browse                      │
└───────────────────────────────────────┬─────────────────────────────────┘
                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  3. API REQUEST (backend-api)                                           │
│     └── ConversationSearchRequest                                       │
│         ├── searchQueries                                               │
│         └── searchSettings                                              │
└───────────────────────────────────────┬─────────────────────────────────┘
                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  4. API RESPONSE (ConversationSearchResponse)                           │
│     └── searchResultGroups[] (resultados orgânicos)                     │
│     └── adsContent: {                                                   │
│           "SearchAdsCarousel": {                                        │
│             "adsRequestId": "uuid",                                     │
│             "preamble": "Patrocinado",                                  │
│             "ads": [SearchAd, SearchAd, ...]                            │
│           }                                                             │
│         }                                                               │
└───────────────────────────────────────┬─────────────────────────────────┘
                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  5. PARSING NO CLIENTE                                                  │
│     └── ApiSearchAdsCarousel → SearchAdsCarousel                        │
│     └── ApiBazaarContentWrapper → BazaarContentWrapper                  │
│     └── Cada ApiSearchAd → SearchAd                                     │
└───────────────────────────────────────┬─────────────────────────────────┘
                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  6. INTEGRAÇÃO NA CONVERSA                                              │
│     └── Mensagem inclui Content.BazaarContent                           │
│     └── Renderizado como carrossel horizontal                           │
└───────────────────────────────────────┬─────────────────────────────────┘
                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  7. TRACKING (quando visível/clicado)                                   │
│     └── Beacon: impression event                                        │
│     └── EncodedAdData enviado para atribuição                           │
│     └── advertiserId, adsRequestId logged                               │
└─────────────────────────────────────────────────────────────────────────┘
```

### Estrutura JSON da Response (Inferida)

```json
{
  "conversation_id": "...",
  "message": {
    "content": {
      "parts": [
        {
          "type": "text",
          "content": "Aqui estão os melhores laptops..."
        },
        {
          "type": "bazaar_content",
          "adsContent": {
            "type": "SearchAdsCarousel",
            "preamble": "Patrocinado",
            "adsRequestId": "uuid-request-id",
            "ads": [
              {
                "adInstanceId": "ad-123",
                "advertiserId": "advertiser-456",
                "creativeId": "creative-789",
                "companyName": "Dell",
                "title": "Dell XPS 15 - Laptop para Programadores",
                "body": "O melhor laptop para desenvolvimento...",
                "imageUrl": "https://...",
                "faviconUrl": "https://...",
                "target": {
                  "type": "url",
                  "value": "https://dell.com/xps15"
                },
                "encodedAdData": {
                  "version": 1,
                  "payload": "base64-encoded-tracking-data"
                }
              }
            ]
          },
          "debugInfo": {
            "type": "production",
            "data": null
          }
        }
      ]
    }
  },
  "searchResultGroups": [
    {
      "title": "Resultados da Web",
      "results": [...]
    }
  ]
}
```

### Tipos de Content na Conversa

O `BazaarContent` é um tipo de content ao lado de todos os outros:

| Content Type | Descrição |
|--------------|-----------|
| `Content.Markdown` | Texto formatado |
| `Content.PlainText` | Texto simples |
| `Content.Image` | Imagem única |
| `Content.ImageList` | Lista de imagens |
| `Content.Video` | Vídeo |
| `Content.Audio` | Áudio |
| `Content.Charts` | Gráficos/Charts |
| `Content.Spreadsheet` | Tabelas |
| `Content.JsonForm` | Formulários |
| `Content.CustomAction` | Ações customizadas |
| **`Content.BazaarContent`** | **ANÚNCIOS (Carrossel)** |
| `Content.Product` | Produto para compra |
| `Content.CreateTextdoc` | Criação de documento |
| `Content.ComputerOutput` | Output de código |
| `Content.AgentAction` | Ação de agente |
| `Content.ReasoningRecap` | Resumo de raciocínio |

---

## 🛒 Integração com Shopping/Commerce

A OpenAI está a construir um **ecossistema de comércio** que pode estar relacionado com anúncios:

### Classes de Commerce
```java
com.openai.feature.commerce.checkout.*
com.openai.feature.commerce.product.*
com.openai.feature.commerce.orders.*
com.openai.feature.commerce.landing.*
```

### Connector Shopping
```
connector:connector_openai_shopping
```

### Funcionalidades de Checkout
- `CreateShoppingCheckoutSessionRequest`
- `UpdateShoppingCheckoutSessionRequest`
- `CompleteShoppingCheckoutSessionRequest`
- `CheckoutConfirmationCitation`

### Integração com Stripe
```java
com.stripe.android.paymentsheet.*
```

---

## 📊 Sistema de Tracking e Analytics

### Impressões
```java
protobuf_analytics_events/v1/ChatgptImageHomeImpression
protobuf_analytics_events/v1/ChatgptImagePromptImpression
```

### Campos de Tracking
```
advertiserId
advertiserTrackingEnabled
applicationTrackingEnabled
trackingId
trackingEnabled
```

### Event Tracking Identificado
- `Impression` - Evento de impressão
- `Card Impression` - Impressão de card
- `Entrypoint Impression` - Impressão de ponto de entrada

---

## 🏷️ Sistema "Bazaar"

O termo **"Bazaar"** parece ser o nome interno do sistema de marketplace/anúncios:

### Referências
```java
BazaarContent
bazaar_content
BazaarContentWrapper
ApiBazaarContentWrapper
Content.BazaarContent
```

### Localização no Chat
O `BazaarContent` é um tipo de `Content` dentro de mensagens de conversa, ao lado de:
- `Spreadsheet`
- Outros tipos de conteúdo rico

---

## 🔗 Endpoints de API Identificados

### Base URLs
```
https://android.chat.openai.com/backend-api/
https://android.chat.openai.com/backend-anon/
https://api.openai.com/v1
https://chatgpt.com/
```

### Endpoints Relevantes
```
/backend-api/estuary/public_content/enc/
```

> **Nota (2026-01-19):** este endpoint não foi observado nas extrações recentes de strings do `base.apk`. Mantém apenas se houver evidência adicional (ex.: nova busca em outros splits, ou confirmação via diff com outra build).

---

## 🛡️ Sistema de Beacons (Tracking)

### Classes de Beacon
```java
com.openai.feature.beacon.*
  - BeaconId
  - BeaconBannerInfo
  - BeaconBottomSheetInfo
  - BeaconModalInfo
  - BeaconActionItem
  - ConversationBeacon
```

### Ações de Beacon
- `GetGoAction`
- `GetProAction`
- `GetPlusAction`
- `DismissAction`
- `OpenUrlAction`
- `FileUploadAction`
- `PhotoUploadAction`
- `InstallWidgetAction`
- `AuthenticateLoginAction`

---

## 🎨 Formato de Apresentação: Carrossel

### Estrutura
```
SearchAdsCarousel
  └── SearchAd[]
      ├── title
      ├── description
      ├── imageUrl
      ├── faviconUrl
      ├── target_url
      ├── headline
      └── encodedAdData (tracking)
```

### UI Components Possíveis
- Carrossel horizontal de produtos/serviços
- Cards com imagem, título e descrição
- CTAs (Call-to-Action) clicáveis
- Favicon do anunciante

---

## 📱 Products Citations (Produtos Referenciados)

### Classes de Produto
```java
ContentReference.Product
ContentReference.ProductCitation
ContentReference.ProductsCitation
ContentReference.ProductReview
ContentReference.ProductReviewsCitation
ContentReference.ProductLookupKey
ContentReference.ProductWithLayout
ContentReference.ProductVariantOption
ContentReference.ProductVariantOptionGroup
ContentReference.ProductRationaleCitation
```

### Dados de Produto
- Price, Price Range
- Rating, Reviews
- Brand
- Variant Options
- Seller Details

---

## 🔮 Previsões sobre a Arquitetura

### Modelo de Anúncios Provável

1. **Search Ads Contextuais**
   - Anúncios aparecem quando o utilizador faz perguntas sobre produtos/serviços
   - Integrados nativamente nas respostas do ChatGPT
   - Formato carrossel horizontal

2. **Shopping Integration**
   - Checkout nativo dentro da app
   - Integração com Stripe para pagamentos
   - Suporte a múltiplos produtos e variantes

3. **Tracking Avançado**
   - Sistema de beacons para tracking de impressões
   - Dados codificados para atribuição
   - Analytics via protobuf

4. **Targeting**
   - Sistema de `AdTarget` e `AdTargetType` sugere targeting baseado em:
     - Contexto da conversa
     - Histórico do utilizador
     - Tipo de query

---

## 🧪 Feature Flags e Experimentos

### Experimentos Identificados
```
new_user_prompt_variant
login_passwordless_variant
cot_summarizer_variant
continue_with_google_color_variant
continue_with_google_position_variant
```

### Sistema de Variantes
O sistema usa variantes para A/B testing, sugerindo que os anúncios podem estar em fase de teste controlado.

> **Nota (2026-01-19):** nesta build não foram encontrados nomes explícitos de flags/experimentos relacionados a `ads` via strings simples; pode existir gating por (a) server-side config, (b) persisted queries, (c) enum/IDs numéricos, ou (d) flags armazenadas/criptografadas.

---

## 📊 Diagrama de Arquitetura Inferida

```
┌─────────────────────────────────────────────────────────────────┐
│                     ChatGPT Android App                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────────┐    ┌──────────────────┐                   │
│  │   Conversation   │    │   Ads Feature    │                   │
│  │     System       │◄───┤                  │                   │
│  └────────┬─────────┘    │  • SearchAd      │                   │
│           │              │  • AdsCarousel   │                   │
│           ▼              │  • AdTarget      │                   │
│  ┌──────────────────┐    │  • EncodedData   │                   │
│  │  Message Content │    └────────┬─────────┘                   │
│  │                  │             │                             │
│  │  • Text          │             │                             │
│  │  • Image         │             ▼                             │
│  │  • BazaarContent │◄───────────────                           │
│  └────────┬─────────┘                                           │
│           │                                                     │
│           ▼              ┌──────────────────┐                   │
│  ┌──────────────────┐    │  Commerce/Shop   │                   │
│  │   UI Rendering   │◄───┤                  │                   │
│  │                  │    │  • Products      │                   │
│  │  • Carousel UI   │    │  • Checkout      │                   │
│  │  • Product Cards │    │  • Orders        │                   │
│  └────────┬─────────┘    └─────────┬────────┘                   │
│           │                        │                             │
│           ▼                        ▼                             │
│  ┌──────────────────────────────────────────┐                   │
│  │            Analytics & Tracking           │                   │
│  │  • Impressions • Beacons • EncodedAdData │                   │
│  └──────────────────────────────────────────┘                   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                    ┌─────────────────┐
                    │   Backend API   │
                    │                 │
                    │ /backend-api/   │
                    │ • Ads serving   │
                    │ • Shopping      │
                    │ • Analytics     │
                    └─────────────────┘
```

---

## 🔑 Conclusões

1. **Estruturas e modelos presentes**: existem modelos e content-types para ads (SearchAds/Bazaar) no cliente; a ativação pode ser server-side/experimentos, não necessariamente uma feature flag legível por strings.

2. **"Search Ads"**: O modelo será anúncios contextuais em resposta a pesquisas/perguntas do utilizador.

3. **Formato Carrossel**: Os anúncios aparecerão como carrosséis de produtos/serviços.

4. **Integração Shopping**: Sistema completo de e-commerce com checkout nativo.

5. **Sistema Bazaar**: Nome interno para o marketplace de conteúdo publicitário.

6. **Tracking Avançado**: Sistema robusto de analytics e atribuição.

7. **Stripe Integration**: Pagamentos processados via Stripe.

---

## 📁 Ficheiros DEX Analisados

| Ficheiro | Tamanho | Conteúdo Relevante |
|----------|---------|-------------------|
| classes.dex | 7.3MB | String "Search Ads", estruturas base |
| classes2.dex | 280KB | Minimal ads content |
| classes3.dex | 8.1MB | AdvertisingIdClient |
| classes4.dex | 10.4MB | **Principal**: Todas as classes ads.* |
| classes5.dex | 4.4MB | AdTargetType, Analytics |
| classes6.dex | 1.8MB | Minimal |

---

*Análise realizada via dex_inspect.py e ferramentas de strings extraction.*