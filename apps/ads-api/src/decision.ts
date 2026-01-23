import crypto from "node:crypto";
import type { DecideAdsRequest, DecideAdsResponse, SearchAd } from "@ai-ads-engine/contracts";
import type { AdsApiConfig } from "./config.js";
import type { DbPool } from "./db.js";
import type { RedisClient } from "./redis.js";
import { searchInventory } from "./inventory.js";
import { freqCapImpressionKey, spentDayKey, spentTotalKey, stableUserKey, utcDayKey } from "./pacing.js";
import { storeAdToken } from "./token.js";

function hashToBucket(stableIdHash: string): number {
  // stable, 0..99
  const digest = crypto.createHash("sha256").update(stableIdHash).digest();
  const firstByte = digest[0] ?? 0;
  return firstByte % 100;
}

function isCommercialQuery(query: string): boolean {
  const q = query.toLowerCase();
  const patterns = [
    "best",
    "melhor",
    "comprar",
    "buy",
    "price",
    "preço",
    "review",
    "vs ",
    "comparar",
    "onde comprar",
    "recomend",
  ];
  return patterns.some((p) => q.includes(p));
}

function trackingAllowedFromConsent(input: DecideAdsRequest): boolean {
  // Default allow (apps can explicitly opt-out with consent.tracking=false).
  const consent = input.user.consent;
  if (!consent) return true;
  return consent.tracking === true;
}

export type DecideDeps = {
  config: AdsApiConfig;
  db: DbPool;
  redis: RedisClient;
};

export async function decideAds(
  deps: DecideDeps,
  publisherId: string,
  input: DecideAdsRequest,
): Promise<DecideAdsResponse> {
  const { config, db, redis } = deps;
  const trackingAllowed = trackingAllowedFromConsent(input);
  const isTierEligible = input.user.tier === "free" || input.user.tier === "go";
  const isSurfaceEligible = input.context.surface === "search" || input.context.surface === "browse";
  if (!isTierEligible || !isSurfaceEligible) return { bazaar_content: null };

  const bucket = hashToBucket(input.user.stableIdHash);
  if (bucket >= config.rolloutPercent) return { bazaar_content: null };

  if (!isCommercialQuery(input.context.query)) return { bazaar_content: null };

  const candidates = await searchInventory(db, {
    publisherId,
    query: input.context.query,
    country: input.user.geo?.country,
    maxAds: Math.min(50, input.placement.maxAds * 10),
  });
  if (candidates.length === 0) return { bazaar_content: null };

  const day = utcDayKey();
  const userKey = trackingAllowed ? stableUserKey(input.user.stableIdHash) : null;

  const campaignIds = Array.from(new Set(candidates.map((c) => c.campaignId)));
  const freqKeys = userKey ? campaignIds.map((campaignId) => freqCapImpressionKey(userKey, campaignId, day)) : [];
  const spentDayKeys = campaignIds.map((campaignId) => spentDayKey(campaignId, day));
  const spentTotalKeys = campaignIds.map((campaignId) => spentTotalKey(campaignId));

  const [freqVals, spentDayVals, spentTotalVals] = await Promise.all([
    freqKeys.length ? redis.mGet(freqKeys) : Promise.resolve([]),
    redis.mGet(spentDayKeys),
    redis.mGet(spentTotalKeys),
  ]);

  const freqByCampaign = new Map<string, number>();
  const spentDayByCampaign = new Map<string, bigint>();
  const spentTotalByCampaign = new Map<string, bigint>();
  for (let i = 0; i < campaignIds.length; i += 1) {
    const campaignId = campaignIds[i]!;
    freqByCampaign.set(campaignId, Number(freqVals[i] ?? 0));
    spentDayByCampaign.set(campaignId, BigInt(spentDayVals[i] ?? "0"));
    spentTotalByCampaign.set(campaignId, BigInt(spentTotalVals[i] ?? "0"));
  }

  const filtered = candidates.filter((c) => {
    if (trackingAllowed && config.freqCapImpressionsPerDay > 0) {
      const seen = freqByCampaign.get(c.campaignId) ?? 0;
      if (seen >= config.freqCapImpressionsPerDay) return false;
    }

    if (c.dailyBudgetMicros !== null) {
      const spent = spentDayByCampaign.get(c.campaignId) ?? 0n;
      if (spent >= c.dailyBudgetMicros) return false;
    }

    if (c.totalBudgetMicros !== null) {
      const spent = spentTotalByCampaign.get(c.campaignId) ?? 0n;
      if (spent >= c.totalBudgetMicros) return false;
    }

    return true;
  });

  const selected = filtered.slice(0, input.placement.maxAds);
  if (selected.length === 0) return { bazaar_content: null };

  const adsRequestId = crypto.randomUUID();
  const preamble = "Sponsored";

  const ads: SearchAd[] = await Promise.all(
    selected.map(async (c) => {
      const adInstanceId = crypto.randomUUID();
      const now = Math.floor(Date.now() / 1000);
      const token = await storeAdToken(redis, config.tokenSecret, {
        iat: now,
        exp: now + 60 * 60, // 1h
        publisherId,
        trackingAllowed,
        stableIdHash: trackingAllowed ? input.user.stableIdHash : undefined,
        adInstanceId,
        creativeId: c.creativeId,
        advertiserId: c.advertiserId,
        campaignId: c.campaignId,
        adUnitId: input.placement.adUnitId,
        adsRequestId,
        targetUrl: c.targetUrl,
      });

      return {
        adInstanceId,
        creativeId: c.creativeId,
        advertiserId: c.advertiserId,
        companyName: c.companyName ?? c.advertiserName,
        title: c.title,
        body: c.body ?? undefined,
        imageUrl: c.imageUrl ?? undefined,
        faviconUrl: c.faviconUrl ?? c.advertiserFaviconUrl ?? undefined,
        target: { type: "Url", value: c.targetUrl },
        adDataToken: token,
        advertiser: {
          id: c.advertiserId,
          name: c.advertiserName,
          url: c.advertiserUrl ?? undefined,
          faviconUrl: c.advertiserFaviconUrl ?? undefined,
        },
      };
    }),
  );

  return {
    bazaar_content: {
      ads_content: {
        type: "SearchAdsCarousel",
        adsRequestId,
        preamble,
        ads,
      },
    },
  };
}
