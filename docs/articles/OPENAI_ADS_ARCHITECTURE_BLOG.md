# OpenAI Ads no ChatGPT (Android): engenharia e arquitetura do sistema “Bazaar”
*Um artigo técnico (estilo blog) baseado em análise estática de APKs e evidências em DEX/JADX.*

> **Contexto**: a OpenAI anunciou que vai introduzir anúncios nos planos **Free** e **Go**.  
> **Objetivo deste artigo**: explicar, de forma clara e “ultra profissional”, como o sistema de ads aparece no **cliente Android**, como flui do backend até à UI e como é instrumentado (feature flags + tracking).

---

## TL;DR

- Os ads surgem como um **tipo de conteúdo** dentro do stream de mensagens: `Content.BazaarContent` (índice `11` no enum de content types).
- O payload de ads é entregue **server-side** e “injetado” na conversa como `ads_content` (o cliente não faz seleção local).
- A exibição é controlada por **feature gating/experimentos** (Statsig), permitindo rollout gradual (por país, tier, percentagem).
- O sistema está preparado para **impressions/click tracking**, com IDs dedicados (`impression_id`, `ad_unit_id`) e token opaco (`adDataToken`).
- Entre builds, houve evolução típica de “ir para produção”: **obfuscação aumentada** e **mais campos de tracking**.

---

## 1) O que foi analisado (metodologia)

Este repositório documenta uma análise de engenharia reversa ao APK Android do ChatGPT, com foco no sistema de ads, usando:

- **JADX** para navegação de código decompilado.
- **inspeção de DEX** para recuperar *serial names* e campos via `kotlinx.serialization` (muito útil quando classes estão obfuscadas).
- diffs entre builds para perceber **quando** e **como** os modelos de ads foram introduzidos e estabilizados.

### Builds relevantes (narrativa)

- **v1.2025.322**: baseline (pré “infra de ads” completa).
- **v1.2025.329**: introduz a infraestrutura de ads (modelos e wrappers mais “legíveis”).
- **v1.2026.013**: versão com aparência de **produção** (obfuscação reforçada + tracking expandido).

---

## 2) A ideia central: ads como “conteúdo” (Bazaar)

O ponto mais importante para entender o design: o cliente Android trata ads como *mais um tipo de conteúdo* no mesmo pipeline que renderiza texto, imagens, etc.

Em termos práticos:

- A conversa é uma lista de conteúdos.
- O backend pode inserir um item do tipo **BazaarContent**.
- Esse item contém `ads_content` com um **carrossel** (Search Ads) e metadados de debug/tracking.

### Diagrama: conteúdo na conversa

```mermaid
flowchart TB
  subgraph Message["Mensagem (lista de conteúdos)"]
    A["Content.Markdown\n(resposta normal)"]
    B["Content.BazaarContent\n(ads)"]
    C["Content.Image\n(opcional)"]
  end
  A --> B --> C
```

---

## 3) Modelo de dados (o que viaja do backend para o cliente)

Com base nos serializers/descritores recuperados, o payload de ads no Android se organiza (conceitualmente) assim:

### Principais entidades

- **`BazaarContentWrapper`**
  - `adsContent` → **`SearchAdsCarousel`**
  - `debugInfo` → **`AdsDebugInfo`** (opcional / interno)
- **`SearchAdsCarousel`**
  - `adsRequestId`
  - `preamble` (label tipo “Patrocinado/Sponsored”)
  - `advertiser` (em algumas variantes, “global” para o carrossel)
  - `ads[]` → lista de **`SearchAd`**
- **`SearchAd`**
  - `adInstanceId`, `creativeId`
  - `title`, `body`
  - `imageUrl`, `faviconUrl` (opcionais, dependendo da variante)
  - `target` → **`AdTarget`** (URL)
  - `advertiser` (objeto) e/ou `advertiserId` (flat, dependendo da variante)
  - `adDataToken` (token opaco, associado a atribuição/tracking)
- **`AdTarget`**
  - `type` (observado como “Url”)
  - `value` (URL de destino)

### Diagrama (Mermaid): “class diagram” do payload

```mermaid
classDiagram
  class BazaarContentWrapper {
    +SearchAdsCarousel adsContent
    +AdsDebugInfo debugInfo
  }

  class SearchAdsCarousel {
    +String adsRequestId
    +String preamble
    +Advertiser advertiser
    +List~SearchAd~ ads
  }

  class SearchAd {
    +String adInstanceId
    +String creativeId
    +String title
    +String body
    +String imageUrl
    +String faviconUrl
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
    +String type
    +String value
  }

  class AdsDebugInfo {
    +String type
    +Any data
  }

  BazaarContentWrapper --> SearchAdsCarousel
  BazaarContentWrapper --> AdsDebugInfo
  SearchAdsCarousel --> "many" SearchAd
  SearchAd --> AdTarget
  SearchAd --> Advertiser
  SearchAdsCarousel --> Advertiser
```

> Nota: a forma exata “API vs Domain model” muda entre builds (e a obfuscação faz com que nem todos os nomes sejam sempre visíveis). O que importa é: **o contrato de payload existe, está serializado, e o cliente sabe renderizar**.

---

## 4) Pipeline de runtime: do backend até à UI (sem seleção local)

O padrão observado sugere esta separação de responsabilidades:

- **Backend** decide elegibilidade + monta payload + injeta `bazaar_content`.
- **Cliente** faz:
  - desserialização do payload,
  - gating (feature flag),
  - renderização em Compose,
  - abertura do URL (Custom Tabs),
  - tracking (impression/click).

### Diagrama (Mermaid): visão end‑to‑end

```mermaid
flowchart LR
  U["Utilizador"] --> Q["Pergunta / prompt"]
  Q --> APP["App Android"]
  APP --> API["Backend (resposta + anexos)"]

  API -->|inclui| BC["bazaar_content\n(Content.BazaarContent)"]
  BC -->|contém| AC["ads_content\n(SearchAdsCarousel)"]
  AC --> UI["Compose UI\n(carrossel)"]

  UI -->|impression| TRK["Tracking\n(impression_id, ad_unit_id, etc.)"]
  UI -->|click| CT["Custom Tabs\n(openUri/Intent)"]
  CT --> ADV["Site/landing do anunciante"]
```

---

## 5) Quando os ads aparecem (gatilhos típicos)

O design está alinhado com “Search Ads”: ads aparecem quando a resposta envolve **pesquisa/navegação** (por ex. *search_tool*, *bing_search*, *browse*).

Isso faz sentido para Free/Go porque:

- permite monetizar sessões onde há “intenção” (informacional/comercial),
- reduz o risco de ads em perguntas puramente pessoais (dependendo da política),
- facilita rotulagem e separação dentro do conteúdo.

### Diagrama (Mermaid): decisão simplificada

```mermaid
flowchart TD
  Start["Nova mensagem"] --> UsesSearch{"Resposta usa search/browse?"}
  UsesSearch -->|Não| NoAds["Sem ads"]
  UsesSearch -->|Sim| Gate{"Feature gate/experimento (Statsig)"}
  Gate -->|OFF| NoAds
  Gate -->|ON| Eligible{"Tier/país/% rollout"}
  Eligible -->|Não elegível| NoAds
  Eligible -->|Elegível| Inject["Backend injeta bazaar_content"]
  Inject --> Render["App renderiza carrossel"]
```

---

## 6) Feature flags e rollout (Statsig)

O cliente utiliza **Statsig** para:

- **feature gates** (liga/desliga),
- **experimentos** (variants/config),
- segmentação baseada em atributos (ex.: tipo de cliente, versão, auth status, device tier).

Isto combina com um rollout realista:

- “US first”, depois outros países,
- percentagens controladas,
- variações de UI e formato de carrossel por experimento,
- diferenciação por “plan_type” (Free/Go vs tiers pagos).

### Diagrama (Mermaid): integração de gating

```mermaid
sequenceDiagram
  participant App as App Android
  participant Statsig as Statsig (ab.chatgpt.com)
  participant Backend as Backend

  App->>Statsig: Fetch config / check_gate / get_experiment
  Statsig-->>App: gates + experiment assignments
  App->>Backend: request conversa (contexto + tool usage)
  Backend-->>App: resposta + (opcional) bazaar_content
  App->>App: se gate ON, renderiza BazaarContent
```

---

## 7) Tracking: impressions, clicks e “tokens opacos”

A instrumentação aparece em duas camadas:

1) **Tracking de ads** (IDs e eventos dedicados)  
2) **Telemetria geral** (perf/diagnósticos)

### Campos típicos observados (nível conceptual)

- `impression_id` (ID único por impressão)
- `ad_unit_id` (slot/posição)
- `creative_id` / `creativeId`
- `advertiser` / `advertiserId`
- `adsRequestId`
- `adDataToken` (token opaco para atribuição server-side)
- `limit_ad_tracking` e `advertiserTrackingEnabled` (controles/consentimento)

### Diagrama (Mermaid): tracking em sequência

```mermaid
sequenceDiagram
  participant UI as UI (Compose)
  participant Analytics as Analytics pipeline
  participant Backend as Backend
  participant Browser as Custom Tabs

  UI->>UI: Renderiza carrossel
  UI->>Analytics: Impression event (impression_id, ad_unit_id, adsRequestId, ...)
  Analytics->>Backend: Envia evento (endpoint interno)

  UI->>UI: Utilizador clica num ad
  UI->>Analytics: Click event (inclui adDataToken)
  Analytics->>Backend: Envia evento (atribuição)
  UI->>Browser: Abre target URL (Custom Tabs)
```

### Porquê trocar “payload encoded” por “token”?

Em builds anteriores aparecem sinais de `EncodedAdData{version,payload}`; em builds mais recentes surge `adDataToken`. Uma leitura plausível (e comum em produção) é:

- mover lógica sensível (atribuição/anti‑fraude/redirect) para o servidor,
- manter no cliente apenas um **token opaco** validado server-side,
- reduzir exposição de detalhes e facilitar evolução do backend sem quebrar o app.

---

## 8) Evolução para produção: obfuscação e campos novos

Comparando uma build onde os modelos ainda eram mais “descobertos” com a build mais recente:

- os *serial names* associados ao namespace “ads.data.*” deixam de ser triviais,
- campos de tracking e “envelopes” ganham forma (ex.: `impression_id`, `ad_unit_id`, `advertiser`),
- aparece `bazaar_data` e artefactos ligados a “beacon”/promo.

**Interpretação**: a app está preparada para rollout e o backend consegue ativar/desativar de forma segura.

---

## 9) O que ainda não dá para afirmar só com estática (limites)

Mesmo com boa cobertura de modelos e UI, há perguntas que exigem análise dinâmica (tráfego real):

- Para que endpoint vão os eventos de ad tracking? (impression/click)
- Como é usado exatamente o `adDataToken` (redirect server-side? atribuição de conversão?)
- Qual a lógica de targeting/eligibilidade no backend (além do gating)?
- Como se garante rotulagem (“Sponsored”) e separação de conteúdo (policy compliance)?

> Recomendação: confirmar via captura de rede (MITM) num dispositivo elegível e/ou instrumentação runtime.

---

## 10) Como validar na prática (sem reinventar a roda)

Este repo já inclui scripts de apoio:

- `scripts/dex_inspect.py` para investigar strings/serializers no DEX.
- `scripts/capture_ads.py` e `scripts/capture_all.py` (addons do mitmproxy) para capturar tráfego.

**Boas práticas para partilha pública**:

- nunca publicar capturas com headers/tokens/IDs,
- redigir e/ou filtrar antes de exportar (PII e credenciais podem aparecer),
- tratar `logs/captures/` como material sensível (mesmo que esteja em `.gitignore`).

---

## 11) Conclusão

O sistema de ads no Android está arquitetado como um **componente de conteúdo** (“Bazaar”) que o backend injeta de forma condicional. A app atua como renderizador + coletor de métricas, controlado por **Statsig** (gates/experimentos), e com um modelo de tracking típico de produção (IDs dedicados + token opaco).

Este desenho é consistente com um rollout para **Free** e **Go**, permitindo:

- ativação gradual e segmentada,
- testes A/B de UX (carrossel, layout, labels),
- medição de impacto (impressions/clicks/revenue_micros),
- evolução rápida do backend com baixa superfície exposta no cliente.

---

## Apêndice: onde este artigo “encaixa” no repo

- visão geral: `docs/EXECUTIVE_SUMMARY.md`
- modelos/serializers e pipeline: `docs/JADX_DEEP_ANALYSIS.md`
- endpoints e stack: `docs/ENDPOINTS_AND_APIS.md`
- feature flags: `docs/STATSIG_FEATURE_FLAGS.md`
- diferenças entre builds: `docs/DIFF_329_VS_013.md`
- scripts: `scripts/dex_inspect.py`, `scripts/capture_ads.py`, `scripts/capture_all.py`

