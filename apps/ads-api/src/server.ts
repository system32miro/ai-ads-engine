import Fastify from "fastify";
import cors from "@fastify/cors";
import type {
  DecideAdsRequest,
  IngestEventsRequest,
  PostConversionRequest,
} from "@ai-ads-engine/contracts";
import {
  DecideAdsRequestSchema,
  IngestEventsRequestSchema,
  PostConversionRequestSchema,
  type IngestEventsResponse,
  type PostConversionResponse,
} from "@ai-ads-engine/contracts";
import type { AdsApiConfig } from "./config.js";
import { registerAdminRoutes } from "./admin.js";
import { getAdminKeyFromHeaders, getPublisherKeyFromHeaders } from "./auth.js";
import { decideAds } from "./decision.js";
import { logDecision } from "./decision-log.js";
import type { DbPool } from "./db.js";
import {
  freqCapImpressionKey,
  microsPerImpressionFromCpm,
  secondsUntilUtcDayEnd,
  spentDayKey,
  spentTotalKey,
  stableUserKey,
  utcDayKey,
} from "./pacing.js";
import type { RedisClient } from "./redis.js";
import crypto from "node:crypto";
import { createAdsApiMetrics } from "./metrics.js";
import { extractOpaqueTokenId, verifyAdToken } from "./token.js";
import { resolvePublisherAuthFromApiKey } from "./publishers.js";
import { rateLimit, rateLimitKey } from "./rate-limit.js";

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileOriginMatchers(origins: string[]): Array<string | RegExp> {
  const matchers: Array<string | RegExp> = [];
  for (const o of origins) {
    if (!o || o === "*") continue;
    if (o.includes("*")) {
      matchers.push(new RegExp(`^${escapeRegExp(o).replace(/\\\*/g, ".*")}$`));
    } else {
      matchers.push(o);
    }
  }
  return matchers;
}

function isOriginAllowed(origin: string, matchers: Array<string | RegExp>): boolean {
  for (const m of matchers) {
    if (typeof m === "string") {
      if (origin === m) return true;
    } else if (m.test(origin)) {
      return true;
    }
  }
  return false;
}

export type AdsApiDeps = {
  config: AdsApiConfig;
  db: DbPool;
  redis: RedisClient;
};

async function incrByBigInt(redis: RedisClient, key: string, increment: bigint): Promise<bigint> {
  const res = await redis.sendCommand(["INCRBY", key, increment.toString()]);
  return BigInt(res as string);
}

function isWithinAttributionWindow(clickTime: Date, windowDays: number): boolean {
  const windowMs = windowDays * 24 * 60 * 60 * 1000;
  return clickTime.getTime() >= Date.now() - windowMs;
}

export function buildServer(deps: AdsApiDeps) {
  const { config, db, redis } = deps;
  // JWT-like tokens can be long; Fastify has a max param length guard.
  const app = Fastify({ logger: true, routerOptions: { maxParamLength: 4096 } });
  const metrics = createAdsApiMetrics();

  const corsMatchers = compileOriginMatchers(config.corsOrigins);
  void app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // server-to-server / curl
      if (config.corsAllowAll) return cb(null, true);
      return cb(null, isOriginAllowed(origin, corsMatchers));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["content-type", "authorization", "x-admin-api-key", "x-publisher-api-key"],
    exposedHeaders: ["x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "retry-after"],
  });

  app.addHook("onSend", async (req, reply, payload) => {
    // Basic API hardening.
    if (!reply.hasHeader("x-content-type-options")) reply.header("x-content-type-options", "nosniff");
    if (!reply.hasHeader("referrer-policy")) reply.header("referrer-policy", "no-referrer");
    if (!reply.hasHeader("x-frame-options")) reply.header("x-frame-options", "DENY");
    if (!reply.hasHeader("permissions-policy")) reply.header("permissions-policy", "interest-cohort=()");
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
    return payload;
  });

  app.addHook("onResponse", async (req, reply) => {
    const route = req.routeOptions?.url ?? "unknown";
    metrics.httpRequestsTotal.inc({
      method: req.method,
      route,
      status_code: String(reply.statusCode),
    });
  });

  app.get("/metrics", async (_req, reply) => {
    return reply
      .header("content-type", "text/plain; version=0.0.4; charset=utf-8")
      .send(metrics.render());
  });

  registerAdminRoutes(app, { config, db: deps.db });

  app.get("/healthz", async () => ({ ok: true }));

  app.get("/v1/publisher/metrics", async (req, reply) => {
    const publisherKey = getPublisherKeyFromHeaders(req.headers);
    if (!publisherKey) return reply.status(401).send({ error: "missing_publisher_api_key" });
    const pubAuth = await resolvePublisherAuthFromApiKey(db, publisherKey);
    if (!pubAuth) return reply.status(401).send({ error: "invalid_publisher_api_key" });
    // Least-privilege: metrics requires an explicit scope.
    if (!pubAuth.scopes.includes("ads:metrics")) {
      return reply.status(403).send({ error: "forbidden" });
    }

    const q = req.query as { hours?: string };
    const hoursRaw = typeof q.hours === "string" ? Number(q.hours) : 24;
    const hours = Number.isFinite(hoursRaw) ? Math.min(168, Math.max(1, Math.trunc(hoursRaw))) : 24;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    const publisherId = pubAuth.publisherId;

    const decisionsAgg = await db.query<{ total: string; filled: string }>(
      `
        SELECT
          COUNT(*)::text AS total,
          COALESCE(SUM(CASE WHEN returned_ads > 0 THEN 1 ELSE 0 END), 0)::text AS filled
        FROM ad_decisions
        WHERE publisher_id = $1::text AND created_at >= $2::timestamptz
      `,
      [publisherId, since],
    );
    const decisionsTotal = Number(decisionsAgg.rows[0]?.total ?? "0");
    const decisionsFilled = Number(decisionsAgg.rows[0]?.filled ?? "0");

    const noFillReasonsAgg = await db.query<{ no_fill_reason: string | null; count: string }>(
      `
        SELECT no_fill_reason, COUNT(*)::text AS count
        FROM ad_decisions
        WHERE publisher_id = $1::text AND created_at >= $2::timestamptz AND returned_ads = 0
        GROUP BY no_fill_reason
        ORDER BY COUNT(*) DESC
      `,
      [publisherId, since],
    );

    const impressionsAgg = await db.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM ad_impressions
        WHERE publisher_id = $1::text AND event_time >= $2::timestamptz
      `,
      [publisherId, since],
    );
    const clicksAgg = await db.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM ad_clicks
        WHERE publisher_id = $1::text AND event_time >= $2::timestamptz
      `,
      [publisherId, since],
    );
    const conversionsAgg = await db.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM ad_conversions
        WHERE publisher_id = $1::text AND event_time >= $2::timestamptz
      `,
      [publisherId, since],
    );

    const impressions = Number(impressionsAgg.rows[0]?.count ?? "0");
    const clicks = Number(clicksAgg.rows[0]?.count ?? "0");
    const conversions = Number(conversionsAgg.rows[0]?.count ?? "0");

    const estSpendMicros = BigInt(impressions) * microsPerImpressionFromCpm(config.defaultCpmMicros);

    const campaigns = await db.query(
      `
        WITH served AS (
          SELECT DISTINCT campaign_id
          FROM ad_decision_ads
          WHERE publisher_id = $1::text AND created_at >= $2::timestamptz AND campaign_id IS NOT NULL
        )
        SELECT
          c.id::text AS campaign_id,
          c.name AS campaign_name,
          c.source AS source,
          c.status AS status,
          a.id AS advertiser_id,
          a.name AS advertiser_name,
          COALESCE(i.impressions, 0)::int AS impressions,
          COALESCE(k.clicks, 0)::int AS clicks,
          COALESCE(v.conversions, 0)::int AS conversions
        FROM served s
        JOIN campaigns c ON c.id = s.campaign_id
        JOIN advertisers a ON a.id = c.advertiser_id
        LEFT JOIN (
          SELECT campaign_id, COUNT(*) AS impressions
          FROM ad_impressions
          WHERE publisher_id = $1::text AND event_time >= $2::timestamptz AND campaign_id IS NOT NULL
          GROUP BY campaign_id
        ) i ON i.campaign_id = c.id
        LEFT JOIN (
          SELECT campaign_id, COUNT(*) AS clicks
          FROM ad_clicks
          WHERE publisher_id = $1::text AND event_time >= $2::timestamptz AND campaign_id IS NOT NULL
          GROUP BY campaign_id
        ) k ON k.campaign_id = c.id
        LEFT JOIN (
          SELECT campaign_id, COUNT(*) AS conversions
          FROM ad_conversions
          WHERE publisher_id = $1::text AND event_time >= $2::timestamptz AND campaign_id IS NOT NULL
          GROUP BY campaign_id
        ) v ON v.campaign_id = c.id
        ORDER BY impressions DESC, clicks DESC, c.created_at DESC
      `,
      [publisherId, since],
    );

    const adUnitsMap = new Map<
      string,
      { adUnitId: string; requests: number; filled: number; impressions: number; clicks: number; conversions: number }
    >();

    const decisionsByAdUnit = await db.query<{ ad_unit_id: string | null; total: string; filled: string }>(
      `
        SELECT
          ad_unit_id,
          COUNT(*)::text AS total,
          COALESCE(SUM(CASE WHEN returned_ads > 0 THEN 1 ELSE 0 END), 0)::text AS filled
        FROM ad_decisions
        WHERE publisher_id = $1::text AND created_at >= $2::timestamptz
        GROUP BY ad_unit_id
      `,
      [publisherId, since],
    );
    for (const row of decisionsByAdUnit.rows) {
      const adUnitId = row.ad_unit_id ?? "(unknown)";
      adUnitsMap.set(adUnitId, {
        adUnitId,
        requests: Number(row.total ?? "0"),
        filled: Number(row.filled ?? "0"),
        impressions: 0,
        clicks: 0,
        conversions: 0,
      });
    }

    const impressionsByAdUnit = await db.query<{ ad_unit_id: string | null; count: string }>(
      `
        SELECT ad_unit_id, COUNT(*)::text AS count
        FROM ad_impressions
        WHERE publisher_id = $1::text AND event_time >= $2::timestamptz
        GROUP BY ad_unit_id
      `,
      [publisherId, since],
    );
    for (const row of impressionsByAdUnit.rows) {
      const adUnitId = row.ad_unit_id ?? "(unknown)";
      const cur = adUnitsMap.get(adUnitId) ?? {
        adUnitId,
        requests: 0,
        filled: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
      };
      cur.impressions = Number(row.count ?? "0");
      adUnitsMap.set(adUnitId, cur);
    }

    const clicksByAdUnit = await db.query<{ ad_unit_id: string | null; count: string }>(
      `
        SELECT ad_unit_id, COUNT(*)::text AS count
        FROM ad_clicks
        WHERE publisher_id = $1::text AND event_time >= $2::timestamptz
        GROUP BY ad_unit_id
      `,
      [publisherId, since],
    );
    for (const row of clicksByAdUnit.rows) {
      const adUnitId = row.ad_unit_id ?? "(unknown)";
      const cur = adUnitsMap.get(adUnitId) ?? {
        adUnitId,
        requests: 0,
        filled: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
      };
      cur.clicks = Number(row.count ?? "0");
      adUnitsMap.set(adUnitId, cur);
    }

    const conversionsByAdUnit = await db.query<{ ad_unit_id: string | null; count: string }>(
      `
        SELECT ad_unit_id, COUNT(*)::text AS count
        FROM ad_conversions
        WHERE publisher_id = $1::text AND event_time >= $2::timestamptz
        GROUP BY ad_unit_id
      `,
      [publisherId, since],
    );
    for (const row of conversionsByAdUnit.rows) {
      const adUnitId = row.ad_unit_id ?? "(unknown)";
      const cur = adUnitsMap.get(adUnitId) ?? {
        adUnitId,
        requests: 0,
        filled: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
      };
      cur.conversions = Number(row.count ?? "0");
      adUnitsMap.set(adUnitId, cur);
    }

    const campaignsOut = campaigns.rows.map((r) => {
      const advertiserId = r.advertiser_id as string;
      let inventorySourceId: string | null = null;
      if (advertiserId.startsWith(`pub_${publisherId}_`)) {
        const rest = advertiserId.slice(`pub_${publisherId}_`.length);
        const idx = rest.indexOf("_");
        if (idx > 0) inventorySourceId = rest.slice(0, idx);
      } else if (advertiserId.startsWith("net_")) {
        const rest = advertiserId.slice("net_".length);
        const idx = rest.indexOf("_");
        if (idx > 0) inventorySourceId = rest.slice(0, idx);
      }

      const imp = Number(r.impressions ?? 0);
      const clk = Number(r.clicks ?? 0);
      const conv = Number(r.conversions ?? 0);
      const spendMicros = BigInt(imp) * microsPerImpressionFromCpm(config.defaultCpmMicros);

      return {
        campaignId: r.campaign_id as string,
        campaignName: r.campaign_name as string,
        source: r.source as string,
        status: r.status as string,
        inventorySourceId,
        advertiserId,
        advertiserName: r.advertiser_name as string,
        impressions: imp,
        clicks: clk,
        conversions: conv,
        ctr: imp > 0 ? clk / imp : 0,
        estimatedSpendMicros: spendMicros.toString(),
      };
    });

    return reply.send({
      publisherId,
      windowHours: hours,
      since: since.toISOString(),
      decisions: {
        total: decisionsTotal,
        filled: decisionsFilled,
        fillRate: decisionsTotal > 0 ? decisionsFilled / decisionsTotal : 0,
      },
      events: {
        impressions,
        clicks,
        conversions,
        ctr: impressions > 0 ? clicks / impressions : 0,
      },
      estimatedSpend: {
        cpmMicros: config.defaultCpmMicros.toString(),
        estimatedSpendMicros: estSpendMicros.toString(),
      },
      noFillReasons: noFillReasonsAgg.rows.map((r) => ({
        reason: (r.no_fill_reason as string | null) ?? "(unknown)",
        count: Number(r.count ?? "0"),
      })),
      campaigns: campaignsOut,
      adUnits: Array.from(adUnitsMap.values()).map((u) => ({
        ...u,
        fillRate: u.requests > 0 ? u.filled / u.requests : 0,
        ctr: u.impressions > 0 ? u.clicks / u.impressions : 0,
      })),
    });
  });

  app.post("/v1/ads/decide", async (req, reply) => {
    const publisherKey = getPublisherKeyFromHeaders(req.headers);
    if (!publisherKey) return reply.status(401).send({ error: "missing_publisher_api_key" });
    const pubAuth = await resolvePublisherAuthFromApiKey(db, publisherKey);
    if (!pubAuth) return reply.status(401).send({ error: "invalid_publisher_api_key" });
    if (!pubAuth.scopes.includes("ads:decide")) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const publisherId = pubAuth.publisherId;

    if (config.rateLimitDecidePerMinute > 0) {
      const decideRl = await rateLimit(
        redis,
        rateLimitKey(["publisher", publisherId, "decide"]),
        config.rateLimitDecidePerMinute,
        1,
      );
      reply.header("x-ratelimit-limit", String(decideRl.limit));
      reply.header("x-ratelimit-remaining", String(decideRl.remaining));
      reply.header("x-ratelimit-reset", String(decideRl.resetAtEpochSeconds));
      if (!decideRl.allowed) {
        reply.header(
          "retry-after",
          String(Math.max(1, decideRl.resetAtEpochSeconds - Math.floor(Date.now() / 1000))),
        );
        return reply.status(429).send({ error: "rate_limited" });
      }
    }

    const parsed = DecideAdsRequestSchema.safeParse(req.body as DecideAdsRequest);
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid_request", issues: parsed.error.issues });
    }
    const decided = await decideAds(deps, publisherId, parsed.data);
    const out = decided.output;
    const returnedAds = decided.meta.returnedAds;
    metrics.adsDecisionsTotal.inc({
      filled: returnedAds > 0 ? "true" : "false",
      surface: parsed.data.context.surface,
      tier: parsed.data.user.tier,
      ad_unit_id: parsed.data.placement.adUnitId,
    });
    if (returnedAds > 0) {
      metrics.adsReturnedAdsTotal.inc(
        {
          surface: parsed.data.context.surface,
          tier: parsed.data.user.tier,
          ad_unit_id: parsed.data.placement.adUnitId,
        },
        returnedAds,
      );
    } else {
      metrics.adsNoFillTotal.inc({
        reason: decided.meta.noFillReason ?? "unknown",
        surface: parsed.data.context.surface,
        tier: parsed.data.user.tier,
        ad_unit_id: parsed.data.placement.adUnitId,
      });
    }
    void logDecision(db, publisherId, parsed.data, out, decided.meta).catch((err) => {
      req.log.warn({ err }, "ad_decision_log_failed");
    });
    return reply.send(out);
  });

  app.post("/v1/ads/conversions", async (req, reply) => {
    const key = getAdminKeyFromHeaders(req.headers);
    if (!key || key !== config.adminApiKey) return reply.status(401).send({ error: "unauthorized" });

    const parsed = PostConversionRequestSchema.safeParse(req.body as PostConversionRequest);
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid_request", issues: parsed.error.issues });
    }

    const { conversionId, clickId, timestampMs, value, currency, metadata } = parsed.data;
    const eventTime = new Date(timestampMs);

    const clickRes = await db.query<{
      request_id: string | null;
      ad_unit_id: string | null;
      ads_request_id: string | null;
      ad_instance_id: string | null;
      publisher_id: string | null;
      advertiser_id: string | null;
      campaign_id: string | null;
      creative_id: string | null;
      stable_id_hash: string | null;
      event_time: unknown;
      client_platform: string | null;
      client_app_version: string | null;
      client_sdk_version: string | null;
    }>(
      `
        SELECT
          request_id,
          ad_unit_id,
          ads_request_id,
          ad_instance_id,
          publisher_id,
          advertiser_id,
          campaign_id::text AS campaign_id,
          creative_id,
          stable_id_hash,
          event_time,
          client_platform,
          client_app_version,
          client_sdk_version
        FROM ad_clicks
        WHERE click_id = $1 OR token_id = $1
        ORDER BY event_time DESC
        LIMIT 1
      `,
      [clickId],
    );

    const click = clickRes.rows[0] ?? null;
    const clickTime = click ? new Date(click.event_time as never) : null;
    const attributed = !!(
      clickTime &&
      Number.isFinite(clickTime.getTime()) &&
      isWithinAttributionWindow(clickTime, config.attributionWindowDays)
    );

    const res = await db.query(
      `
        INSERT INTO ad_conversions (
          conversion_id,
          click_id,
          event_time,
          timestamp_ms,
          value,
          currency,
          request_id,
          ad_unit_id,
          ads_request_id,
          ad_instance_id,
          publisher_id,
          advertiser_id,
          campaign_id,
          creative_id,
          stable_id_hash,
          client_platform,
          client_app_version,
          client_sdk_version,
          metadata
        )
        VALUES ($1, $2, $3::timestamptz, $4::bigint, $5, $6, $7, $8, $9, $10, $11, $12, $13::uuid, $14, $15, $16, $17, $18, $19::jsonb)
        ON CONFLICT (conversion_id) DO NOTHING
      `,
      [
        conversionId,
        clickId,
        eventTime,
        timestampMs,
        value ?? null,
        currency ?? null,
        attributed ? click?.request_id ?? null : null,
        attributed ? click?.ad_unit_id ?? null : null,
        attributed ? click?.ads_request_id ?? null : null,
        attributed ? click?.ad_instance_id ?? null : null,
        attributed ? click?.publisher_id ?? null : null,
        attributed ? click?.advertiser_id ?? null : null,
        attributed ? click?.campaign_id ?? null : null,
        attributed ? click?.creative_id ?? null : null,
        attributed ? click?.stable_id_hash ?? null : null,
        attributed ? click?.client_platform ?? null : null,
        attributed ? click?.client_app_version ?? null : null,
        attributed ? click?.client_sdk_version ?? null : null,
        metadata ? JSON.stringify(metadata) : null,
      ],
    );

    const accepted = (res.rowCount ?? 0) > 0;
    if (accepted) metrics.adsEventsAcceptedTotal.inc({ type: "conversion" });

    const out: PostConversionResponse = { accepted, attributed };
    return reply.send(out);
  });

  app.post("/v1/ads/events", async (req, reply) => {
    const parsed = IngestEventsRequestSchema.safeParse(req.body as IngestEventsRequest);
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid_request", issues: parsed.error.issues });
    }

    if (config.rateLimitEventsPerMinute > 0) {
      const eventsIncrement = Math.max(1, Math.min(100, parsed.data.events.length));
      const ip = (req.ip || "unknown").replace(/[^a-zA-Z0-9:._-]/g, "_");
      const eventsRl = await rateLimit(
        redis,
        rateLimitKey(["ip", ip, "events"]),
        config.rateLimitEventsPerMinute,
        eventsIncrement,
      );
      reply.header("x-ratelimit-limit", String(eventsRl.limit));
      reply.header("x-ratelimit-remaining", String(eventsRl.remaining));
      reply.header("x-ratelimit-reset", String(eventsRl.resetAtEpochSeconds));
      if (!eventsRl.allowed) {
        reply.header(
          "retry-after",
          String(Math.max(1, eventsRl.resetAtEpochSeconds - Math.floor(Date.now() / 1000))),
        );
        return reply.status(429).send({ error: "rate_limited" });
      }
    }

    let accepted = 0;
    for (const event of parsed.data.events) {
      const claims = await verifyAdToken(redis, config.tokenSecret, event.adDataToken);
      if (!claims) continue;

      const trackingAllowed = claims.trackingAllowed ?? true;

      const eventTime = new Date(event.timestampMs);
      const clientPlatform = trackingAllowed ? (event.client?.platform ?? null) : null;
      const clientAppVersion = trackingAllowed ? (event.client?.appVersion ?? null) : null;
      const clientSdkVersion = trackingAllowed ? (event.client?.sdkVersion ?? null) : null;

      if (event.type === "impression") {
        const res = await db.query(
          `
            INSERT INTO ad_impressions (
              impression_id,
              event_time,
              timestamp_ms,
              viewability_ms,
              request_id,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id,
              creative_id,
              stable_id_hash,
              client_platform,
              client_app_version,
              client_sdk_version
            )
            VALUES ($1, $2::timestamptz, $3::bigint, $4::int, $5, $6, $7, $8, $9, $10, $11::uuid, $12, $13, $14, $15, $16)
            ON CONFLICT (impression_id) DO NOTHING
          `,
          [
            event.impressionId,
            eventTime,
            event.timestampMs,
            event.viewabilityMs ?? null,
            trackingAllowed ? event.requestId ?? null : null,
            event.adUnitId ?? claims.adUnitId ?? null,
            event.adsRequestId ?? claims.adsRequestId ?? null,
            event.adInstanceId ?? claims.adInstanceId ?? null,
            claims.publisherId ?? "demo",
            claims.advertiserId ?? null,
            claims.campaignId ?? null,
            claims.creativeId ?? null,
            trackingAllowed ? claims.stableIdHash ?? null : null,
            clientPlatform,
            clientAppVersion,
            clientSdkVersion,
          ],
        );

        if (res.rowCount === 0) continue;
        accepted += 1;
        metrics.adsEventsAcceptedTotal.inc({ type: event.type });

        if (claims.campaignId && trackingAllowed && claims.stableIdHash) {
          const day = utcDayKey(eventTime);
          const ttl = secondsUntilUtcDayEnd(eventTime);
          const userKey = stableUserKey(claims.stableIdHash);

          const freqKey = freqCapImpressionKey(userKey, claims.campaignId, day);
          const freqCount = await redis.incr(freqKey);
          if (freqCount === 1) await redis.expire(freqKey, ttl);

          const cost = microsPerImpressionFromCpm(config.defaultCpmMicros);
          const costMicros = cost > 0n ? cost : 1n;

          const dayKey = spentDayKey(claims.campaignId, day);
          const daySpent = await incrByBigInt(redis, dayKey, costMicros);
          if (daySpent === costMicros) await redis.expire(dayKey, ttl);

          await incrByBigInt(redis, spentTotalKey(claims.campaignId), costMicros);
        }

        req.log.info(
          {
            type: event.type,
            adInstanceId: claims.adInstanceId,
            adUnitId: claims.adUnitId,
            adsRequestId: claims.adsRequestId,
            timestampMs: event.timestampMs,
          },
          "ad_event",
        );
      } else if (event.type === "click") {
        const tokenId = extractOpaqueTokenId(event.adDataToken);
        const clickId = tokenId ?? event.clickId;
        const res = await db.query(
          `
            INSERT INTO ad_clicks (
              click_id,
              token_id,
              impression_id,
              event_time,
              timestamp_ms,
              request_id,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id,
              creative_id,
              stable_id_hash,
              client_platform,
              client_app_version,
              client_sdk_version
            )
            VALUES ($1, $2, $3, $4::timestamptz, $5::bigint, $6, $7, $8, $9, $10, $11, $12::uuid, $13, $14, $15, $16, $17)
            ON CONFLICT (click_id) DO UPDATE
            SET
              token_id = COALESCE(ad_clicks.token_id, EXCLUDED.token_id),
              impression_id = COALESCE(ad_clicks.impression_id, EXCLUDED.impression_id),
              request_id = COALESCE(ad_clicks.request_id, EXCLUDED.request_id),
              ad_unit_id = COALESCE(ad_clicks.ad_unit_id, EXCLUDED.ad_unit_id),
              ads_request_id = COALESCE(ad_clicks.ads_request_id, EXCLUDED.ads_request_id),
              ad_instance_id = COALESCE(ad_clicks.ad_instance_id, EXCLUDED.ad_instance_id),
              advertiser_id = COALESCE(ad_clicks.advertiser_id, EXCLUDED.advertiser_id),
              campaign_id = COALESCE(ad_clicks.campaign_id, EXCLUDED.campaign_id),
              creative_id = COALESCE(ad_clicks.creative_id, EXCLUDED.creative_id),
              stable_id_hash = COALESCE(ad_clicks.stable_id_hash, EXCLUDED.stable_id_hash),
              client_platform = COALESCE(ad_clicks.client_platform, EXCLUDED.client_platform),
              client_app_version = COALESCE(ad_clicks.client_app_version, EXCLUDED.client_app_version),
              client_sdk_version = COALESCE(ad_clicks.client_sdk_version, EXCLUDED.client_sdk_version)
          `,
          [
            clickId,
            tokenId,
            event.impressionId ?? null,
            eventTime,
            event.timestampMs,
            trackingAllowed ? event.requestId ?? null : null,
            event.adUnitId ?? claims.adUnitId ?? null,
            event.adsRequestId ?? claims.adsRequestId ?? null,
            event.adInstanceId ?? claims.adInstanceId ?? null,
            claims.publisherId ?? "demo",
            claims.advertiserId ?? null,
            claims.campaignId ?? null,
            claims.creativeId ?? null,
            trackingAllowed ? claims.stableIdHash ?? null : null,
            clientPlatform,
            clientAppVersion,
            clientSdkVersion,
          ],
        );
        accepted += 1;
        metrics.adsEventsAcceptedTotal.inc({ type: event.type });
        req.log.info(
          {
            type: event.type,
            adInstanceId: claims.adInstanceId,
            adUnitId: claims.adUnitId,
            adsRequestId: claims.adsRequestId,
            timestampMs: event.timestampMs,
          },
          "ad_event",
        );
      } else if (event.type === "conversion") {
        const res = await db.query(
          `
            INSERT INTO ad_conversions (
              conversion_id,
              click_id,
              event_time,
              timestamp_ms,
              value,
              currency,
              request_id,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id,
              creative_id,
              stable_id_hash,
              client_platform,
              client_app_version,
              client_sdk_version
            )
            VALUES ($1, $2, $3::timestamptz, $4::bigint, $5, $6, $7, $8, $9, $10, $11, $12, $13::uuid, $14, $15, $16, $17, $18)
            ON CONFLICT (conversion_id) DO NOTHING
          `,
          [
            event.conversionId,
            event.clickId ?? null,
            eventTime,
            event.timestampMs,
            event.value ?? null,
            event.currency ?? null,
            trackingAllowed ? event.requestId ?? null : null,
            event.adUnitId ?? claims.adUnitId ?? null,
            event.adsRequestId ?? claims.adsRequestId ?? null,
            event.adInstanceId ?? claims.adInstanceId ?? null,
            claims.publisherId ?? "demo",
            claims.advertiserId ?? null,
            claims.campaignId ?? null,
            claims.creativeId ?? null,
            trackingAllowed ? claims.stableIdHash ?? null : null,
            clientPlatform,
            clientAppVersion,
            clientSdkVersion,
          ],
        );
        if (res.rowCount === 0) continue;
        accepted += 1;
        metrics.adsEventsAcceptedTotal.inc({ type: event.type });
        req.log.info(
          {
            type: event.type,
            adInstanceId: claims.adInstanceId,
            adUnitId: claims.adUnitId,
            adsRequestId: claims.adsRequestId,
            timestampMs: event.timestampMs,
          },
          "ad_event",
        );
      }
    }

    const res: IngestEventsResponse = { accepted };
    return reply.send(res);
  });

  app.get("/r/:token", async (req, reply) => {
    if (config.rateLimitRedirectPerMinute > 0) {
      const ip = (req.ip || "unknown").replace(/[^a-zA-Z0-9:._-]/g, "_");
      const redirectRl = await rateLimit(
        redis,
        rateLimitKey(["ip", ip, "redirect"]),
        config.rateLimitRedirectPerMinute,
        1,
      );
      reply.header("x-ratelimit-limit", String(redirectRl.limit));
      reply.header("x-ratelimit-remaining", String(redirectRl.remaining));
      reply.header("x-ratelimit-reset", String(redirectRl.resetAtEpochSeconds));
      if (!redirectRl.allowed) {
        reply.header(
          "retry-after",
          String(Math.max(1, redirectRl.resetAtEpochSeconds - Math.floor(Date.now() / 1000))),
        );
        return reply.status(429).send({ error: "rate_limited" });
      }
    }

    const token = (req.params as { token: string }).token;
    const claims = await verifyAdToken(redis, config.tokenSecret, token);
    if (!claims) return reply.status(400).send({ error: "invalid_token" });

    const trackingAllowed = claims.trackingAllowed ?? true;
    const tokenId = extractOpaqueTokenId(token);
    const clickId = tokenId ?? `clk_r_${crypto.randomUUID()}`;
    const nowMs = Date.now();
    const eventTime = new Date(nowMs);

    metrics.adsRedirectClicksTotal.inc({ ad_unit_id: claims.adUnitId ?? "unknown" });

    void db
      .query(
        `
          INSERT INTO ad_clicks (
            click_id,
            token_id,
            impression_id,
            event_time,
            timestamp_ms,
            request_id,
            ad_unit_id,
            ads_request_id,
            ad_instance_id,
            publisher_id,
            advertiser_id,
            campaign_id,
            creative_id,
            stable_id_hash,
            client_platform,
            client_app_version,
            client_sdk_version
          )
          VALUES ($1, $2, $3, $4::timestamptz, $5::bigint, $6, $7, $8, $9, $10, $11, $12::uuid, $13, $14, $15, $16, $17)
          ON CONFLICT (click_id) DO UPDATE
          SET
            event_time = EXCLUDED.event_time,
            timestamp_ms = EXCLUDED.timestamp_ms,
            token_id = COALESCE(ad_clicks.token_id, EXCLUDED.token_id),
            ad_unit_id = COALESCE(ad_clicks.ad_unit_id, EXCLUDED.ad_unit_id),
            ads_request_id = COALESCE(ad_clicks.ads_request_id, EXCLUDED.ads_request_id),
            ad_instance_id = COALESCE(ad_clicks.ad_instance_id, EXCLUDED.ad_instance_id),
            advertiser_id = COALESCE(ad_clicks.advertiser_id, EXCLUDED.advertiser_id),
            campaign_id = COALESCE(ad_clicks.campaign_id, EXCLUDED.campaign_id),
            creative_id = COALESCE(ad_clicks.creative_id, EXCLUDED.creative_id),
            stable_id_hash = COALESCE(ad_clicks.stable_id_hash, EXCLUDED.stable_id_hash)
        `,
        [
          clickId,
          tokenId,
          null,
          eventTime,
          nowMs,
          null,
          claims.adUnitId ?? null,
          claims.adsRequestId ?? null,
          claims.adInstanceId ?? null,
          claims.publisherId ?? "demo",
          claims.advertiserId ?? null,
          claims.campaignId ?? null,
          claims.creativeId ?? null,
          trackingAllowed ? claims.stableIdHash ?? null : null,
          null,
          null,
          null,
        ],
      )
      .catch((err) => {
        req.log.warn({ err }, "ad_click_persist_failed");
      });

    req.log.info(
      {
        type: "redirect",
        adInstanceId: claims.adInstanceId,
        creativeId: claims.creativeId,
        advertiserId: claims.advertiserId,
        adUnitId: claims.adUnitId,
        adsRequestId: claims.adsRequestId,
      },
      "ad_click_redirect",
    );

    return reply.redirect(claims.targetUrl);
  });

  return app;
}
