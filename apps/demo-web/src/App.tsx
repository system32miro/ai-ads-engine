import type { DecideAdsResponse, ImpressionEvent, ClickEvent } from "@ai-ads-engine/contracts";
import { AdsClient } from "@ai-ads-engine/sdk";
import { SearchAdsCarouselView } from "@ai-ads-engine/react";
import React, { useMemo, useState } from "react";

const DEFAULT_BASE_URL = "http://localhost:8787";

export function App() {
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URL);
  const [publisherApiKey, setPublisherApiKey] = useState(
    (import.meta as any).env?.VITE_PUBLISHER_API_KEY ?? "",
  );
  const [stableIdHash, setStableIdHash] = useState("demo-user-7");
  const [tier, setTier] = useState<"free" | "go" | "plus">("free");
  const [country, setCountry] = useState("US");
  const [query, setQuery] = useState("best laptop for coding");
  const [adUnitId, setAdUnitId] = useState("search_carousel_1");
  const [response, setResponse] = useState<DecideAdsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const client = useMemo(() => new AdsClient({ baseUrl, publisherApiKey }), [baseUrl, publisherApiKey]);

  async function decide() {
    setLoading(true);
    setError(null);
    try {
      const res = await client.decide({
        requestId: `req_${Date.now()}`,
        user: {
          stableIdHash,
          tier,
          geo: { country },
          consent: { personalization: false, tracking: true },
        },
        context: { query, surface: "search" },
        placement: { adUnitId, format: "carousel", maxAds: 3 },
      });
      setResponse(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setResponse(null);
    } finally {
      setLoading(false);
    }
  }

  async function sendEvent(event: ImpressionEvent | ClickEvent) {
    try {
      await client.ingestEvents({ events: [event] });
    } catch {
      // Best-effort for demo
    }
  }

  return (
    <div style={{ padding: 16, maxWidth: 1100, margin: "0 auto" }}>
      <h1 style={{ marginTop: 0 }}>AI Ads Engine — Demo</h1>
      <p style={{ color: "#6b7280", marginTop: -6 }}>
        Decide → render `bazaar_content` → impression/click events → redirect
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 12,
          alignItems: "end",
        }}
      >
        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#6b7280" }}>Publisher API key</span>
          <input
            value={publisherApiKey}
            onChange={(e) => setPublisherApiKey(e.target.value)}
            placeholder="pub_…"
            style={{ padding: 10, borderRadius: 10, border: "1px solid #e5e7eb" }}
          />
        </label>

        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#6b7280" }}>Stable ID (hash)</span>
          <input
            value={stableIdHash}
            onChange={(e) => setStableIdHash(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #e5e7eb" }}
          />
        </label>

        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#6b7280" }}>API base URL</span>
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #e5e7eb" }}
          />
        </label>

        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#6b7280" }}>Tier</span>
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as any)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #e5e7eb" }}
          >
            <option value="free">free</option>
            <option value="go">go</option>
            <option value="plus">plus</option>
          </select>
        </label>

        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#6b7280" }}>Country</span>
          <input
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #e5e7eb" }}
          />
        </label>

        <label style={{ gridColumn: "1 / span 2", display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#6b7280" }}>Query</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #e5e7eb" }}
          />
        </label>

        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#6b7280" }}>Ad unit</span>
          <input
            value={adUnitId}
            onChange={(e) => setAdUnitId(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #e5e7eb" }}
          />
        </label>
      </div>

      <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
        <button
          onClick={decide}
          disabled={loading}
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            border: "1px solid #111827",
            background: "#111827",
            color: "white",
            cursor: "pointer",
          }}
        >
          {loading ? "Deciding…" : "Decide ads"}
        </button>
        {error ? <div style={{ color: "#b91c1c" }}>{error}</div> : null}
      </div>

      <div style={{ marginTop: 18 }}>
        {response?.bazaar_content === null ? (
          <div style={{ marginBottom: 12, color: "#6b7280" }}>
            No ads returned. Tip: increase `ADS_ROLLOUT_PERCENT` in `.env` (and restart `ads-api`),
            or try a different Stable ID.
          </div>
        ) : null}
        <SearchAdsCarouselView
          bazaarContent={response?.bazaar_content ?? null}
          adUnitId={adUnitId}
          redirectBaseUrl={baseUrl}
          client={{ platform: "web", appVersion: "demo" }}
          onImpression={sendEvent}
          onClick={sendEvent}
        />
      </div>

      <details style={{ marginTop: 16 }}>
        <summary style={{ cursor: "pointer" }}>Raw response</summary>
        <pre style={{ background: "#0b1020", color: "#e5e7eb", padding: 12, borderRadius: 12 }}>
          {JSON.stringify(response, null, 2)}
        </pre>
      </details>
    </div>
  );
}
