import { AdsClient } from "../client.js";
import type { AdEvent } from "@ai-ads-engine/contracts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type FetchCall = {
  url: string;
  init?: RequestInit;
};

function createMockFetch() {
  const calls: FetchCall[] = [];

  const fetchImpl: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });

    if (url.endsWith("/v1/ads/decide")) {
      return new Response(
        JSON.stringify({
          bazaar_content: {
            ads_content: {
              type: "SearchAdsCarousel",
              adsRequestId: "adsreq_1",
              preamble: "Sponsored",
              ads: [
                {
                  adInstanceId: "adinst_1",
                  creativeId: "creative_1",
                  advertiserId: "adv_1",
                  title: "Stub ad",
                  target: { type: "Url", value: "https://example.com" },
                  adDataToken: "tok_1.sig_1",
                },
              ],
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url.endsWith("/v1/ads/events")) {
      const body = typeof init?.body === "string" ? init.body : "";
      let accepted = 0;
      try {
        const parsed = JSON.parse(body) as { events?: unknown[] };
        accepted = Array.isArray(parsed.events) ? parsed.events.length : 0;
      } catch {
        // ignore
      }
      return new Response(JSON.stringify({ accepted }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  return { fetchImpl, calls };
}

async function waitFor(condition: () => boolean, timeoutMs = 1_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await waitMs(10);
  }
  throw new Error("timeout waiting for condition");
}

function makeImpression(impressionId: string): AdEvent {
  return {
    type: "impression",
    timestampMs: Date.now(),
    impressionId,
    viewabilityMs: 500,
    adDataToken: "tok_1.sig_1",
    adUnitId: "search_carousel_1",
    adsRequestId: "adsreq_1",
    adInstanceId: "adinst_1",
    client: { platform: "server", sdkVersion: "sdk-smoke" },
  };
}

async function testAutoFlush() {
  const { fetchImpl, calls } = createMockFetch();
  const client = new AdsClient({
    baseUrl: "http://ads.local",
    fetchImpl,
    events: { enabled: true, maxBatchSize: 2, flushIntervalMs: 60_000 },
  });

  assert(client.queueSize() === 0, "expected empty queue");
  client.trackEvent(makeImpression("imp_1"));
  assert(client.queueSize() === 1, "expected queue size 1");

  client.trackEvent(makeImpression("imp_2")); // should trigger auto-flush (>= maxBatchSize)

  await waitFor(() => client.queueSize() === 0, 1_000);
  const eventCalls = calls.filter((c) => c.url.endsWith("/v1/ads/events"));
  assert(eventCalls.length === 1, `expected 1 events call, got ${eventCalls.length}`);

  client.stop();
}

async function testMaxQueueSizeOverflow() {
  const { fetchImpl } = createMockFetch();
  const client = new AdsClient({
    baseUrl: "http://ads.local",
    fetchImpl,
    events: { enabled: true, maxBatchSize: 1_000, maxQueueSize: 3, flushIntervalMs: 60_000 },
  });

  client.trackEvents([makeImpression("imp_a"), makeImpression("imp_b"), makeImpression("imp_c")]);
  assert(client.queueSize() === 3, "expected queue size 3");

  client.trackEvents([makeImpression("imp_d"), makeImpression("imp_e")]);
  assert(client.queueSize() === 3, "expected queue size capped at 3");

  client.stop();
}

await testAutoFlush();
await testMaxQueueSizeOverflow();
console.log("[sdk] smoke ok");

