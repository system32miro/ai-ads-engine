# Arquitetura Completa do Sistema de Ads - ChatGPT Android

**Data**: 2026-01-20
**Versao Analisada**: v1.2026.013
**Status**: Analise Estatica Completa (~95%)

---

## Sumario Executivo

Esta analise completou a Fase 1 do plano, alcancando ~95% de compreensao da arquitetura de ads do ChatGPT Android. Os principais gaps restantes requerem analise dinamica (mitmproxy, Frida).

---

## 1. Estruturas de Dados (100%)

### 1.1 SearchAd (`az/r0.java`)

```
Campos:
- adInstanceId (String)     - ID unico da instancia do ad
- creativeId (String)       - ID do creative
- title (String)            - Titulo do anuncio
- body (String?)            - Corpo do texto
- imageUrl (String?)        - URL da imagem
- target (AdTarget)         - URL de destino
- adDataToken (String?)     - Token de tracking
- advertiser (Advertiser?)  - Dados do anunciante
```

### 1.2 AdTarget (`az/c.java`)

```
Campos:
- type (AdTargetType)       - Tipo: "Url"
- value (String)            - URL de destino
```

### 1.3 SearchAdsCarousel (`az/u0.java`)

```
Campos:
- adsRequestId (String)     - ID do request
- advertiser (Advertiser?)  - Info do anunciante
- ads (List<SearchAd>)      - Lista de ads
- preamble (String?)        - Texto "Sponsored"
```

### 1.4 BazaarContent (`y30/u.java`)

```
Campos:
- adsContent (SearchAdsCarousel) - Carousel de ads
Content Type Index: 11
```

### 1.5 AdEvent (`ol0/c.java`)

```
Campos:
- id (String)               - ID do evento
- version (int)             - Versao
- type (String)             - Tipo (impression, click)
- timestamp_ms (long)       - Timestamp
- network_name (String)     - Nome da rede
- creative_id (String)      - ID do creative
- placement (String?)       - Posicionamento
- ad_unit_id (String)       - ID da unidade de ad
- impression_id (String?)   - ID da impressao
- app_user_id (String)      - ID do utilizador
- app_session_id (String)   - ID da sessao
- revenue_micros (Long?)    - Revenue em micros
- currency (String?)        - Moeda
- precision (String?)       - Precisao
- mediator_error_code (Int?) - Codigo de erro
```

### 1.6 ImpressionEvent (`j80/v3.java`)

```
Campos:
- type (String)             - Default: "impression"
- timestamp (Instant)       - Timestamp
- cardId (String)           - ID do card
- dwellTimeSeconds (double) - Tempo de visualizacao
```

---

## 2. GraphQL Queries (100%)

### 2.1 Mutations Descobertas

| Nome | Descricao | Ficheiro |
|------|-----------|----------|
| `GizmoActionOperationUpdate` | Atualizar status de operacao | `rh0/u.java` |
| `GizmoSubmitReview` | Submeter review | `rh0/a1.java` |
| `GizmoSidebar` | Acoes de sidebar | `rh0/x0.java` |

### 2.2 Queries Descobertas

| Nome | Descricao | Ficheiro |
|------|-----------|----------|
| `GizmoDiscovery` | Descoberta de GPTs | `rh0/j0.java` |
| `GizmoWithMemory` | GPTs com memoria | `rh0/k1.java` |
| `GizmoBootstrap` | Bootstrap inicial | `rh0/y.java` |
| `GizmoGetReview` | Obter review | `rh0/m0.java` |
| `GizmoOauthRedirect` | OAuth redirect | `rh0/p0.java` |
| `GetGizmoPreview` | Preview de GPT | `rh0/c.java` |
| `GizmoUserActionSettings` | Settings de acoes | `rh0/f1.java` |

### 2.3 Nota sobre Ads

Os ads NAO sao carregados via GraphQL. Sao parte do response streaming da API principal (`chatgpt-backend.com`), dentro do campo `bazaar_content`.

---

## 3. Sistema de Beacons (100%)

### 3.1 Tipos de Beacons (`li0/vb.java`)

| Enum | Valor JSON |
|------|------------|
| `SearchAds` | `"bazaar"` |
| `BeaconBanner` | `"beacon_banner"` |
| `BeaconBottomSheet` | `"beacon_bottom_sheet"` |

### 3.2 Eventos de Beacon (`k00/o.java`)

Quando um beacon e mostrado:
```json
{
  "beacon_id": "...",
  "view_type": "...",
  "latency_ms": 123
}
```

Quando um beacon e clicado:
```json
{
  "beacon_id": "...",
  "action_item_id": "...",
  "view_type": "...",
  "visibility_duration_ms": 5000
}
```

### 3.3 Tracking Events

| Campo | Descricao |
|-------|-----------|
| `beacon_id` | ID unico do beacon |
| `view_type` | Tipo de visualizacao |
| `latency_ms` | Latencia de carregamento |
| `visibility_duration_ms` | Tempo visivel |
| `action_item_id` | ID da acao tomada |

---

## 4. Click Handlers (100%)

### 4.1 Fluxo de Click

```
User Click
    |
    v
Compose onClick
    |
    v
a4.openUri(url)  <-- Metodo descoberto em r70/a.java
    |
    v
CustomTabsActivityResultContract
    |
    v
Chrome Custom Tabs
    |
    v
URL do Advertiser
```

### 4.2 CustomTabsActivityResultContract

Ficheiro: `com/openai/platform/uri/CustomTabsActivityResultContract.java`

```java
// Cria intent para abrir URL em Chrome Custom Tabs
public Intent createIntent(Context context, Uri uri) {
    return new Intent().setData(uri)
        .putExtra("ACTIVITY_OPTIONS_BUNDLE", ...);
}
```

### 4.3 Uso do adDataToken

O `adDataToken` e incluido no tracking mas NAO modifica a URL de destino. E provavel que seja usado para:
1. Registar impressao no servidor
2. Atribuir conversao
3. Calcular revenue

---

## 5. Analytics Classes (100%)

### 5.1 AnalyticsEventEnvelope (Protobuf)

Ficheiro: `protobuf_analytics_events/v1/AnalyticsEventEnvelope.java`

```
Campos:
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

### 5.2 Plataformas de Analytics

| Plataforma | Uso |
|------------|-----|
| **Statsig** | Feature flags, A/B testing |
| **Segment** | Event tracking |
| **Datadog RUM** | Telemetria de performance |
| **Sentry** | Error tracking |

### 5.3 Eventos de Impression

Ficheiros: `protobuf_analytics_events/v1/Chatgpt*Impression.java`

- `ChatgptImageSelectionDialogImpression`
- `ChatgptImagePromptImpression`
- `ChatgptImageLightboxImpression`
- `ChatgptAppDirectoryImpression`
- etc.

---

## 6. Content Types (100%)

### 6.1 Enum ContentType (`o30/i0.java`)

| Index | Tipo |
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

### 6.2 Enum MessageAuthor (`c40/f5.java`)

| Index | Autor |
|-------|-------|
| 0 | User |
| 1 | Assistant |
| 31 | **Bazaar** (ADS) |
| 32 | Unknown |

### 6.3 Tool Types (`n30/g.java`)

| Key | Tipo |
|-----|------|
| `browser` | BrowseResult |
| `bing_search` | BrowseResult |
| `python` | Python |
| `dalle` | Dalle |
| **`bazaar`** | **N0** (Ads) |
| `canmore` | Canvas |
| `file_search` | FileSearch |

---

## 7. Endpoints Descobertos

| Endpoint | Funcao |
|----------|--------|
| `api.openai.com/v1` | API principal |
| `chatgpt-backend.com` | Backend ChatGPT |
| `ab.chatgpt.com/v1` | Statsig A/B testing |
| `auth.openai.com` | Autenticacao |

---

## 8. Diagrama de Arquitetura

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

## 9. Gap Analysis Final

```
Estruturas de Dados:     [####################] 100%
GraphQL Queries:         [####################] 100%
Sistema de Beacons:      [####################] 100%
Click Handlers:          [####################] 100%
Analytics Classes:       [####################] 100%
Content Types:           [####################] 100%
Endpoints:               [##################--]  90%
Server-Side Logic:       [##########----------]  50%
---------------------------------------------------------
TOTAL:                   [###################-]  95%
```

### Gaps Restantes (Requer Analise Dinamica)

1. **Endpoint de Ads** - O endpoint exato para obter ads ainda nao foi confirmado (provavelmente embutido no response principal)

2. **Server-Side Logic** - Criterios de targeting, decisao de mostrar ads

3. **Payload Real** - JSON real do `bazaar_content` em producao

---

## 10. Proximos Passos (Fase 2)

### Para completar a 100%:

1. **Configurar mitmproxy** com certificado no device
2. **Capturar trafego real** de ads
3. **Documentar JSON format** real
4. **(Opcional) Frida hooks** para tracking runtime

### Comandos para Fase 2:

```bash
# Iniciar mitmproxy
mitmproxy -p 8080

# Frida hook para CustomTabs
frida -U -f com.openai.chatgpt -l hook_customtabs.js

# Frida hook para Statsig
frida -U -f com.openai.chatgpt -l hook_statsig.js
```

---

*Documento gerado automaticamente pela analise estatica do APK v1.2026.013*
