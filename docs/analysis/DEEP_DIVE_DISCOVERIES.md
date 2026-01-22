# 🆕 Novas Descobertas - Análise Profunda V013

**Data**: 2026-01-20

---

## 1. 📊 Sistema de Ad Analytics (ol0/a.java)

Encontrei o serializer para **eventos de ads** com campos de analytics:

```java
// ol0/a.java - PluginGeneratedSerialDescriptor("ad", ...)
pluginGeneratedSerialDescriptor.k("id", false);
pluginGeneratedSerialDescriptor.k("version", false);
pluginGeneratedSerialDescriptor.k("type", false);
pluginGeneratedSerialDescriptor.k("timestamp_ms", false);
pluginGeneratedSerialDescriptor.k("network_name", false);
pluginGeneratedSerialDescriptor.k("placement", false);
pluginGeneratedSerialDescriptor.k("ad_unit_id", false);      // ← ID da unidade de ad
pluginGeneratedSerialDescriptor.k("impression_id", false);   // ← ID único da impressão
pluginGeneratedSerialDescriptor.k("app_user_id", false);     // ← ID do usuário
pluginGeneratedSerialDescriptor.k("app_session_id", false);  // ← Sessão
pluginGeneratedSerialDescriptor.k("revenue_micros", true);   // ← Revenue em micros!
pluginGeneratedSerialDescriptor.k("currency", true);         // ← Moeda (USD)
pluginGeneratedSerialDescriptor.k("precision", true);
pluginGeneratedSerialDescriptor.k("mediator_error_code", true);
```

### 💰 Campos de Revenue

- **`revenue_micros`**: Revenue do ad em micros (1/1,000,000)
- **`currency`**: Moeda do revenue
- **`network_name`**: Nome da rede de ads

Isto sugere que a OpenAI pode estar usando uma **ad mediation network** (como AdMob, AppLovin, ou similar) para servir os ads.

---

## 2. 🎯 Sistema de Impressions (j80/v3.java)

```java
// j80/v3.java - Evento de Impressão
public final class v3 extends g4 {
    public final String f31953a;      // Tipo: default = "impression"
    public final Instant f31954b;     // Timestamp
    public final String f31955c;      // ID ou contexto
    public final double f31956d;      // Possivelmente revenue/score

    public v3(String str, Instant instant) {
        this.f31953a = "impression";  // Tipo fixo
        this.f31954b = instant;
        this.f31955c = str;
        this.f31956d = 0.0d;
    }
}
```

---

## 3. 🔔 Sistema de Beacons

### Tipos de Beacon Identificados

| Classe | Tipo | Propósito |
|--------|------|-----------|
| `li0/vb.BeaconBanner` | `beacon_banner` | Banner promocional |
| `li0/vb.BeaconBottomSheet` | `beacon_bottom_sheet` | Bottom sheet modal |
| `yy/e5.beacon_banner_cta` | CTA do banner | Click tracking |
| `j00/w0.beacon_banner_info` | Info do banner | Metadados |
| `j00/w0.beacon_modal_info` | Info do modal | Metadados |
| `j00/w0.beacon_bottom_sheet_info` | Info do bottom sheet | Metadados |

### Estrutura do Beacon Banner (j00/t.java)

```java
public final class t implements v0 {
    public final String f31120a;  // Título: "Try uploading an image"
    public final String f31121b;  // Descrição: "Uploading an image will improve your experience"
    public final f1 f31122c;      // Ação/tipo
}
```

---

## 4. 💾 Sistema "Calpico" (Database Local)

Descobri uma base de dados local chamada **"Calpico"**:

### Schema das Tabelas

```sql
CREATE TABLE DBCalpicoMessageRecord (
    roomId TEXT NOT NULL,
    messageId TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    PRIMARY KEY(roomId, messageId)
);

CREATE TABLE DBCalpicoMessageChunk (
    roomId TEXT NOT NULL,
    messageId TEXT NOT NULL,
    chunkIndex INTEGER NOT NULL,
    chunk BLOB NOT NULL,
    PRIMARY KEY(roomId, messageId, chunkIndex),
    FOREIGN KEY (roomId, messageId)
        REFERENCES DBCalpicoMessageRecord(roomId, messageId)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE DBCalpicoRoomPreviewsCache (
    id TEXT NOT NULL PRIMARY KEY,
    updatedAt INTEGER NOT NULL,
    payload TEXT NOT NULL
);

CREATE TABLE DBCalpicoRoomsCache (
    id TEXT NOT NULL PRIMARY KEY,
    updatedAt INTEGER NOT NULL,
    payload TEXT NOT NULL
);

CREATE TABLE DBCalpicoUsersCache (
    accountUserId TEXT NOT NULL PRIMARY KEY,
    payload TEXT NOT NULL
);

CREATE TABLE DBWebSocketTopicOffset (
    topicId TEXT NOT NULL PRIMARY KEY,
    offset TEXT
);
```

### O que é "Calpico"?

- **Calpico** parece ser o nome interno do sistema de **cache/persistência** de conversas
- Armazena mensagens em **chunks** (provavelmente para streaming)
- Mantém cache de rooms, users, e previews
- Tracks WebSocket topic offsets para sincronização

---

## 5. 📈 Mapeamento de Classes Atualizado

| Classe Obfuscada | Nome Original (Inferido) | Área |
|------------------|--------------------------|------|
| `ol0/a.java` | `AdEventSerializer` | Analytics |
| `ol0/c.java` | `AdEvent` | Analytics |
| `j80/v3.java` | `ImpressionEvent` | Impressions |
| `j80/t3.java` | `ImpressionEventSerializer` | Impressions |
| `j00/t.java` | `BeaconBannerInfo` | Beacons |
| `j00/r0.java` | `BeaconModalInfo` | Beacons |
| `j00/z.java` | `BeaconBottomSheetInfo` | Beacons |
| `b10/a.java` | `CalpicoMigration` | Database |
| `yy/e5.java` | `BeaconBannerCta` | Feature Flag |
| `yy/m4.java` | `FeatureArea` (Beacon) | Feature Flags |

---

## 6. 🎯 Arquitetura de Tracking Completa

```
┌─────────────────────────────────────────────────────────────────┐
│                     AD TRACKING SYSTEM                          │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────┐     ┌─────────────────┐     ┌──────────────┐  │
│  │   Ad View   │────▶│  ImpressionEvent │────▶│  Analytics   │  │
│  │  (Compose)  │     │    (j80/v3)      │     │   Server     │  │
│  └─────────────┘     │  - type          │     └──────────────┘  │
│         │            │  - timestamp     │                       │
│         │            │  - context_id    │                       │
│         ▼            └─────────────────┘                        │
│  ┌─────────────┐                                                │
│  │  Ad Click   │     ┌─────────────────┐     ┌──────────────┐  │
│  │             │────▶│    AdEvent       │────▶│  Analytics   │  │
│  └─────────────┘     │    (ol0/c)       │     │   Server     │  │
│                      │  - ad_unit_id    │     └──────────────┘  │
│                      │  - impression_id │                       │
│                      │  - app_user_id   │                       │
│                      │  - revenue_micros│                       │
│                      │  - network_name  │                       │
│                      └─────────────────┘                        │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │                    BEACON SYSTEM                            ││
│  │  ┌───────────────┐  ┌───────────────┐  ┌─────────────────┐ ││
│  │  │ BeaconBanner  │  │ BeaconModal   │  │ BeaconBottomSheet│ ││
│  │  │ (promotional) │  │ (upsell)      │  │ (feature promo) │ ││
│  │  └───────────────┘  └───────────────┘  └─────────────────┘ ││
│  └─────────────────────────────────────────────────────────────┘│
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## 7. 🔮 Hipóteses

### Sobre `revenue_micros`

Isto sugere que a OpenAI pode:
1. Estar usando **programmatic ads** com bidding
2. Ou ter um sistema de **cost tracking** para ads internos
3. Ou estar reportando revenue para um **ad mediation layer**

### Sobre `network_name`

Pode indicar:
1. Múltiplas fontes de ads (OpenAI + parceiros)
2. Ou diferentes networks para diferentes mercados
3. Ou A/B testing entre networks

### Sobre o Sistema Beacon

Os Beacons parecem ser para **promoções internas** (features, uploads, etc.) além de ads externos.

---

*Descobertas adicionadas 2026-01-20*
