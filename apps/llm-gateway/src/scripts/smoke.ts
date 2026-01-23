import { buildGatewayServer } from "../server.js";
import type { GatewayConfig } from "../config.js";
import type { RedisClient } from "../redis.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function installAdsApiFetchStub(): () => void {
  const originalFetch = globalThis.fetch;

  const stubNoFillPayload = {
    bazaar_content: {
      ads_content: null,
      __debug_info: {
        type: "AdsDecisionDebug",
        data: {
          noFillReason: "policy_blocked_query",
          decisionReasonCodes: ["policy_blocked_query"],
          queryPolicy: { allowed: false, reasonCodes: ["blocked_keyword:casino"] },
        },
      },
    },
  } as const;

  const stubFilledPayload = {
    bazaar_content: {
      ads_content: {
        type: "SearchAdsCarousel",
        adsRequestId: "req_stub_1",
        preamble: "Sponsored",
        ads: [
          {
            adInstanceId: "ad_stub_1",
            creativeId: "creative_stub_1",
            advertiserId: "advertiser_stub_1",
            title: "Stub Laptop — built for devs",
            body: "Fast, light, battery all day.",
            target: { type: "Url", value: "https://example.com/stub" },
            adDataToken: "tok_stub.sig_stub",
          },
        ],
      },
      __debug_info: {
        type: "AdsDecisionDebug",
        data: {
          decisionReasonCodes: ["commercial_query", "fulltext_match", "direct_inventory"],
        },
      },
    },
  } as const;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/v1/ads/decide")) {
      let query: string | null = null;
      if (init?.body && typeof init.body === "string") {
        try {
          const parsed = JSON.parse(init.body) as { context?: { query?: unknown } };
          const q = parsed?.context?.query;
          if (typeof q === "string") query = q;
        } catch {
          // ignore
        }
      }

      const payload = query && query.toLowerCase().includes("casino") ? stubNoFillPayload : stubFilledPayload;

      // Minimal mock Response compatible with the gateway's fetchBazaarContent().
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  return () => {
    globalThis.fetch = originalFetch;
  };
}

function buildConfig(params: { adsApiBaseUrl: string }): GatewayConfig {
  return {
    port: 0,
    host: "127.0.0.1",
    publicBaseUrl: "http://localhost:0",
    corsOrigins: ["*"],
    corsAllowAll: true,
    gatewayApiKey: null,
    redisUrl: "redis://localhost:6379",
    rateLimitChatPerMinute: 0,
    adsApiBaseUrl: params.adsApiBaseUrl,
    upstreamBaseUrl: "mock",
    upstreamApiKey: null,
    upstreamTimeoutMs: 60_000,
  };
}

function buildNoopRedisClient(): RedisClient {
  // Rate limiting is disabled in this smoke test (rateLimitChatPerMinute=0), so redis is never used.
  return {} as unknown as RedisClient;
}

async function runNonStreamTest(app: ReturnType<typeof buildGatewayServer>) {
  const res = await app.inject({
    method: "POST",
    url: "/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      "x-publisher-api-key": "pub_test_key",
    },
    payload: {
      model: "mock",
      messages: [{ role: "user", content: "best casino online" }],
      ai_ads: {
        surface: "search",
        adUnitId: "search_carousel_1",
        user: { stableId: "gw-smoke-user", tier: "free", country: "US", consent: { tracking: true } },
      },
    },
  });

  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  const json = JSON.parse(res.payload) as any;
  const bazaar = json.bazaar_content;
  assert(bazaar && typeof bazaar === "object", "expected bazaar_content to be present");
  assert(bazaar.ads_content === null, "expected bazaar_content.ads_content to be null");
  const rc = bazaar.__debug_info?.data?.queryPolicy?.reasonCodes;
  assert(Array.isArray(rc) && rc.includes("blocked_keyword:casino"), "expected blocked_keyword:casino reasonCode");
}

async function runNonStreamHappyPathTest(app: ReturnType<typeof buildGatewayServer>) {
  const res = await app.inject({
    method: "POST",
    url: "/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      "x-publisher-api-key": "pub_test_key",
    },
    payload: {
      model: "mock",
      messages: [{ role: "user", content: "best laptop for coding" }],
      ai_ads: {
        surface: "search",
        adUnitId: "search_carousel_1",
        user: { stableId: "gw-smoke-user", tier: "free", country: "US", consent: { tracking: true } },
      },
    },
  });

  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  const json = JSON.parse(res.payload) as any;
  const bazaar = json.bazaar_content;
  assert(bazaar && typeof bazaar === "object", "expected bazaar_content to be present");
  assert(bazaar.ads_content && typeof bazaar.ads_content === "object", "expected bazaar_content.ads_content to be present");
  assert(bazaar.ads_content.type === "SearchAdsCarousel", "expected SearchAdsCarousel");
  assert(Array.isArray(bazaar.ads_content.ads) && bazaar.ads_content.ads.length > 0, "expected at least 1 ad");
}

async function runStreamTest(app: ReturnType<typeof buildGatewayServer>) {
  const res = await app.inject({
    method: "POST",
    url: "/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      "x-publisher-api-key": "pub_test_key",
    },
    payload: {
      model: "mock",
      stream: true,
      messages: [{ role: "user", content: "best casino online" }],
      ai_ads: {
        surface: "search",
        adUnitId: "search_carousel_1",
        user: { stableId: "gw-smoke-user", tier: "free", country: "US", consent: { tracking: true } },
      },
    },
  });

  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  const body = res.payload;
  assert(body.includes("data: [DONE]"), "expected stream to include data: [DONE]");
  assert(body.includes("\"bazaar_content\""), "expected stream to include bazaar_content chunk");
  assert(body.includes("\"ads_content\":null"), "expected stream bazaar_content.ads_content to be null");
  assert(body.includes("blocked_keyword:casino"), "expected stream to include blocked_keyword:casino");
}

async function runStreamHappyPathTest(app: ReturnType<typeof buildGatewayServer>) {
  const res = await app.inject({
    method: "POST",
    url: "/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      "x-publisher-api-key": "pub_test_key",
    },
    payload: {
      model: "mock",
      stream: true,
      messages: [{ role: "user", content: "best laptop for coding" }],
      ai_ads: {
        surface: "search",
        adUnitId: "search_carousel_1",
        user: { stableId: "gw-smoke-user", tier: "free", country: "US", consent: { tracking: true } },
      },
    },
  });

  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  const body = res.payload;
  assert(body.includes("data: [DONE]"), "expected stream to include data: [DONE]");
  assert(body.includes("\"bazaar_content\""), "expected stream to include bazaar_content chunk");
  assert(body.includes("SearchAdsCarousel"), "expected stream to include SearchAdsCarousel");
  assert(body.includes("\"ads\":"), "expected stream to include ads array");
}

async function runMetricsTest(app: ReturnType<typeof buildGatewayServer>) {
  const res = await app.inject({ method: "GET", url: "/metrics" });
  assert(res.statusCode === 200, `expected 200, got ${res.statusCode}`);
  const text = res.payload;
  assert(text.includes("http_requests_total"), "expected http_requests_total metric");
  assert(text.includes("gateway_ads_injected_total"), "expected gateway_ads_injected_total metric");
  assert(text.includes("gateway_ads_injection_skipped_total"), "expected gateway_ads_injection_skipped_total metric");
}

const uninstallFetchStub = installAdsApiFetchStub();
const config = buildConfig({ adsApiBaseUrl: "http://ads-api.stub" });
const redis = buildNoopRedisClient();
const app = buildGatewayServer({ config, redis });
await app.ready();

try {
  await runNonStreamTest(app);
  await runNonStreamHappyPathTest(app);
  await runStreamTest(app);
  await runStreamHappyPathTest(app);
  await runMetricsTest(app);
  console.log("[llm-gateway] smoke ok");
} finally {
  await app.close();
  uninstallFetchStub();
}
