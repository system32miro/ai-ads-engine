import type { DecideAdsRequest, DecideAdsResponse } from "@ai-ads-engine/contracts";
import type { GatewayConfig } from "./config.js";
import { randomId, sha256Base64Url } from "./ids.js";
import type { ChatCompletionsRequest } from "./openai-types.js";

function lastUserMessageText(input: ChatCompletionsRequest): string {
  for (let i = input.messages.length - 1; i >= 0; i -= 1) {
    const m = input.messages[i];
    if (m?.role !== "user") continue;
    if (typeof m.content === "string" && m.content.trim().length) return m.content.trim();
  }
  return "";
}

export function shouldInjectAds(input: ChatCompletionsRequest): boolean {
  const surface = input.ai_ads?.surface ?? "chat";
  return surface === "search" || surface === "browse";
}

export function buildDecideRequest(input: ChatCompletionsRequest): DecideAdsRequest | null {
  if (!shouldInjectAds(input)) return null;

  const query = lastUserMessageText(input);
  if (!query) return null;

  const user = input.ai_ads?.user ?? {};
  const stableIdHash =
    user.stableIdHash ??
    (user.stableId ? sha256Base64Url(user.stableId) : sha256Base64Url("anon"));

  const tier = user.tier ?? "free";
  const country = user.country ?? "US";
  const consent = user.consent
    ? { personalization: !!user.consent.personalization, tracking: !!user.consent.tracking }
    : undefined;

  return {
    requestId: randomId("gw_req"),
    user: { stableIdHash, tier, geo: { country }, consent },
    context: { query, surface: input.ai_ads?.surface ?? "chat" },
    placement: {
      adUnitId: input.ai_ads?.adUnitId ?? "search_carousel_1",
      format: "carousel",
      maxAds: Math.min(10, Math.max(1, input.ai_ads?.maxAds ?? 3)),
    },
  };
}

export async function fetchBazaarContent(
  config: GatewayConfig,
  decide: DecideAdsRequest,
  publisherApiKey: string,
): Promise<DecideAdsResponse["bazaar_content"] | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(2_000, config.upstreamTimeoutMs));
  try {
    const res = await fetch(`${config.adsApiBaseUrl}/v1/ads/decide`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-publisher-api-key": publisherApiKey },
      body: JSON.stringify(decide),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as DecideAdsResponse;
    return json.bazaar_content ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
