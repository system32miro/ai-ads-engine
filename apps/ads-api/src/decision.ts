import crypto from "node:crypto";
import type { DecideAdsRequest, DecideAdsResponse, SearchAd } from "@ai-ads-engine/contracts";
import type { AdsApiConfig } from "./config.js";
import type { DbPool } from "./db.js";
import type { RedisClient } from "./redis.js";
import { searchInventory } from "./inventory.js";
import { freqCapImpressionKey, spentDayKey, spentTotalKey, stableUserKey, utcDayKey } from "./pacing.js";
import { storeAdToken } from "./token.js";
import { evaluateCreativePolicy, evaluateQueryPolicy } from "./policy.js";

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

export type DecideMeta = {
  returnedAds: number;
  adsRequestId: string | null;
  noFillReason: string | null;
  decisionReasonCodes: string[] | null;
  queryPolicy: { allowed: boolean; reasonCodes: string[] } | null;
};

function noFillResponse(params: {
  includeDebug: boolean;
  publisherId: string;
  noFillReason: string;
  decisionReasonCodes?: string[] | null;
  queryPolicy?: { allowed: boolean; reasonCodes: string[] } | null;
}): DecideAdsResponse {
  const { includeDebug, publisherId, noFillReason, decisionReasonCodes, queryPolicy } = params;
  if (!includeDebug) return { bazaar_content: null };
  return {
    bazaar_content: {
      ads_content: null,
      __debug_info: {
        type: "AdsDecisionDebug",
        data: {
          publisherId,
          noFillReason,
          decisionReasonCodes: decisionReasonCodes ?? [noFillReason],
          queryPolicy: queryPolicy ? { allowed: queryPolicy.allowed, reasonCodes: queryPolicy.reasonCodes } : undefined,
          counts: {
            candidates: 0,
            policyRejected: 0,
            eligibleAfterPolicy: 0,
            eligibleAfterPacing: 0,
            selected: 0,
          },
          ads: [],
        },
      },
    },
  };
}

export async function decideAds(
  deps: DecideDeps,
  publisherId: string,
  input: DecideAdsRequest,
): Promise<{ output: DecideAdsResponse; meta: DecideMeta }> {
  const { config, db, redis } = deps;
  const includeDebug = config.includeDebugInfo;
  const trackingAllowed = trackingAllowedFromConsent(input);
  const isTierEligible = input.user.tier === "free" || input.user.tier === "go";
  const isSurfaceEligible = input.context.surface === "search" || input.context.surface === "browse";
  if (!isTierEligible) {
    return {
      output: noFillResponse({ includeDebug, publisherId, noFillReason: "ineligible_tier" }),
      meta: {
        returnedAds: 0,
        adsRequestId: null,
        noFillReason: "ineligible_tier",
        decisionReasonCodes: ["ineligible_tier"],
        queryPolicy: null,
      },
    };
  }
  if (!isSurfaceEligible) {
    return {
      output: noFillResponse({ includeDebug, publisherId, noFillReason: "ineligible_surface" }),
      meta: {
        returnedAds: 0,
        adsRequestId: null,
        noFillReason: "ineligible_surface",
        decisionReasonCodes: ["ineligible_surface"],
        queryPolicy: null,
      },
    };
  }

  const bucket = hashToBucket(input.user.stableIdHash);
  if (bucket >= config.rolloutPercent) {
    return {
      output: noFillResponse({ includeDebug, publisherId, noFillReason: "rollout_bucket" }),
      meta: {
        returnedAds: 0,
        adsRequestId: null,
        noFillReason: "rollout_bucket",
        decisionReasonCodes: ["rollout_bucket"],
        queryPolicy: null,
      },
    };
  }

  const queryPolicy = evaluateQueryPolicy(config, input.context.query, input.context.categories);
  if (!queryPolicy.allowed) {
    return {
      output: noFillResponse({
        includeDebug,
        publisherId,
        noFillReason: "policy_blocked_query",
        decisionReasonCodes: ["policy_blocked_query"],
        queryPolicy,
      }),
      meta: {
        returnedAds: 0,
        adsRequestId: null,
        noFillReason: "policy_blocked_query",
        decisionReasonCodes: ["policy_blocked_query"],
        queryPolicy,
      },
    };
  }

  if (!isCommercialQuery(input.context.query)) {
    return {
      output: noFillResponse({
        includeDebug,
        publisherId,
        noFillReason: "non_commercial_query",
        decisionReasonCodes: ["non_commercial_query"],
        queryPolicy,
      }),
      meta: {
        returnedAds: 0,
        adsRequestId: null,
        noFillReason: "non_commercial_query",
        decisionReasonCodes: ["non_commercial_query"],
        queryPolicy,
      },
    };
  }

  const candidates = await searchInventory(db, {
    publisherId,
    query: input.context.query,
    country: input.user.geo?.country,
    maxAds: Math.min(50, input.placement.maxAds * 10),
  });
  if (candidates.length === 0) {
    return {
      output: noFillResponse({
        includeDebug,
        publisherId,
        noFillReason: "no_candidates",
        decisionReasonCodes: ["no_candidates"],
        queryPolicy,
      }),
      meta: {
        returnedAds: 0,
        adsRequestId: null,
        noFillReason: "no_candidates",
        decisionReasonCodes: ["no_candidates"],
        queryPolicy,
      },
    };
  }

  const policyRejectedCreativeIds = new Set<string>();
  const policyReasonsByCreativeId = new Map<string, string[]>();
  const policyFiltered = candidates.filter((c) => {
    const res = evaluateCreativePolicy(config, c);
    if (!res.allowed) {
      policyRejectedCreativeIds.add(c.creativeId);
      policyReasonsByCreativeId.set(c.creativeId, res.reasonCodes);
      return false;
    }
    return true;
  });

  const candidatesAfterPolicy = policyFiltered;
  if (candidatesAfterPolicy.length === 0) {
    return {
      output: noFillResponse({
        includeDebug,
        publisherId,
        noFillReason: "policy_filtered_all",
        decisionReasonCodes: ["policy_filtered_all"],
        queryPolicy,
      }),
      meta: {
        returnedAds: 0,
        adsRequestId: null,
        noFillReason: "policy_filtered_all",
        decisionReasonCodes: ["policy_filtered_all"],
        queryPolicy,
      },
    };
  }

  const day = utcDayKey();
  const userKey = trackingAllowed ? stableUserKey(input.user.stableIdHash) : null;

  const campaignIds = Array.from(new Set(candidatesAfterPolicy.map((c) => c.campaignId)));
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

  const filtered = candidatesAfterPolicy.filter((c) => {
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
  if (selected.length === 0) {
    return {
      output: noFillResponse({
        includeDebug,
        publisherId,
        noFillReason: "pacing_filtered_all",
        decisionReasonCodes: ["pacing_filtered_all"],
        queryPolicy,
      }),
      meta: {
        returnedAds: 0,
        adsRequestId: null,
        noFillReason: "pacing_filtered_all",
        decisionReasonCodes: ["pacing_filtered_all"],
        queryPolicy,
      },
    };
  }

  const adsRequestId = crypto.randomUUID();
  const preamble = "Sponsored";

  const decisionReasonCodes: string[] = [
    "commercial_query",
    "fulltext_match",
    selected.some((c) => c.campaignSource === "network") ? "network_fallback" : "direct_inventory",
  ];

  const adReasonsByInstanceId: Record<
    string,
    { reasonCodes: string[]; creativeId: string; advertiserId: string; campaignId: string }
  > = {};

  const ads: SearchAd[] = await Promise.all(
    selected.map(async (c) => {
      const adInstanceId = crypto.randomUUID();
      const now = Math.floor(Date.now() / 1000);
      const perAdReasonCodes: string[] = [
        c.campaignSource === "network" ? "network_fallback" : "direct_inventory",
        "fulltext_match",
      ];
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

      adReasonsByInstanceId[adInstanceId] = {
        reasonCodes: perAdReasonCodes,
        creativeId: c.creativeId,
        advertiserId: c.advertiserId,
        campaignId: c.campaignId,
      };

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

  // Persist decision→ads mapping for audit (best-effort; don't block response on failures).
  void (async () => {
    try {
      const values: unknown[] = [];
      const rowsSql: string[] = [];
      let i = 1;
      for (const ad of ads) {
        const meta = adReasonsByInstanceId[ad.adInstanceId];
        if (!meta) continue;
        rowsSql.push(
          `($${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++}::uuid, $${i++}, $${i++}::jsonb)`,
        );
        values.push(
          adsRequestId,
          publisherId,
          input.requestId,
          input.placement.adUnitId,
          ad.adInstanceId,
          meta.advertiserId,
          meta.campaignId,
          meta.creativeId,
          JSON.stringify({ reasonCodes: meta.reasonCodes }),
        );
      }
      if (!rowsSql.length) return;
      await db.query(
        `
          INSERT INTO ad_decision_ads (
            ads_request_id,
            publisher_id,
            request_id,
            ad_unit_id,
            ad_instance_id,
            advertiser_id,
            campaign_id,
            creative_id,
            reasons
          )
          VALUES ${rowsSql.join(",")}
          ON CONFLICT (ads_request_id, ad_instance_id) DO NOTHING
        `,
        values,
      );
    } catch {
      // ignore
    }
  })();

  const output: DecideAdsResponse = {
    bazaar_content: {
      ads_content: {
        type: "SearchAdsCarousel",
        adsRequestId,
        preamble,
        ads,
      },
      __debug_info: includeDebug
        ? {
            type: "AdsDecisionDebug",
            data: {
              publisherId,
              decisionReasonCodes,
              queryPolicy: { allowed: queryPolicy.allowed, reasonCodes: queryPolicy.reasonCodes },
              counts: {
                candidates: candidates.length,
                policyRejected: policyRejectedCreativeIds.size,
                eligibleAfterPolicy: candidatesAfterPolicy.length,
                eligibleAfterPacing: filtered.length,
                selected: selected.length,
              },
              rejected: includeDebug
                ? {
                    policy: Array.from(policyReasonsByCreativeId.entries()).map(([creativeId, reasonCodes]) => ({
                      creativeId,
                      reasonCodes,
                    })),
                  }
                : undefined,
              ads: Object.entries(adReasonsByInstanceId).map(([adInstanceId, info]) => ({
                adInstanceId,
                creativeId: info.creativeId,
                advertiserId: info.advertiserId,
                campaignId: info.campaignId,
                reasonCodes: info.reasonCodes,
              })),
            },
          }
        : undefined,
    },
  };

  return {
    output,
    meta: {
      returnedAds: ads.length,
      adsRequestId,
      noFillReason: null,
      decisionReasonCodes,
      queryPolicy: { allowed: queryPolicy.allowed, reasonCodes: queryPolicy.reasonCodes },
    },
  };
}
