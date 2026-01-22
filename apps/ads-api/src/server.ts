import Fastify from "fastify";
import cors from "@fastify/cors";
import type { DecideAdsRequest, IngestEventsRequest } from "@ai-ads-engine/contracts";
import {
  DecideAdsRequestSchema,
  IngestEventsRequestSchema,
  type IngestEventsResponse,
} from "@ai-ads-engine/contracts";
import type { AdsApiConfig } from "./config.js";
import { registerAdminRoutes } from "./admin.js";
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
import { extractOpaqueTokenId, verifyAdToken } from "./token.js";

export type AdsApiDeps = {
  config: AdsApiConfig;
  db: DbPool;
  redis: RedisClient;
};

async function incrByBigInt(redis: RedisClient, key: string, increment: bigint): Promise<bigint> {
  const res = await redis.sendCommand(["INCRBY", key, increment.toString()]);
  return BigInt(res as string);
}

export function buildServer(deps: AdsApiDeps) {
  const { config, db, redis } = deps;
  // JWT-like tokens can be long; Fastify has a max param length guard.
  const app = Fastify({ logger: true, routerOptions: { maxParamLength: 4096 } });

  void app.register(cors, {
    origin: true,
    methods: ["GET", "POST", "OPTIONS"],
  });

  registerAdminRoutes(app, { config, db: deps.db });

  app.get("/healthz", async () => ({ ok: true }));

  app.post("/v1/ads/decide", async (req, reply) => {
    const parsed = DecideAdsRequestSchema.safeParse(req.body as DecideAdsRequest);
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid_request", issues: parsed.error.issues });
    }
    const out = await decideAds(deps, parsed.data);
    void logDecision(db, parsed.data, out).catch((err) => {
      req.log.warn({ err }, "ad_decision_log_failed");
    });
    return reply.send(out);
  });

  app.post("/v1/ads/events", async (req, reply) => {
    const parsed = IngestEventsRequestSchema.safeParse(req.body as IngestEventsRequest);
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid_request", issues: parsed.error.issues });
    }

    let accepted = 0;
    for (const event of parsed.data.events) {
      const claims = await verifyAdToken(redis, config.tokenSecret, event.adDataToken);
      if (!claims) continue;

      const eventTime = new Date(event.timestampMs);
      const clientPlatform = event.client?.platform ?? null;
      const clientAppVersion = event.client?.appVersion ?? null;
      const clientSdkVersion = event.client?.sdkVersion ?? null;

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
              advertiser_id,
              campaign_id,
              creative_id,
              stable_id_hash,
              client_platform,
              client_app_version,
              client_sdk_version
            )
            VALUES ($1, $2::timestamptz, $3::bigint, $4::int, $5, $6, $7, $8, $9, $10::uuid, $11, $12, $13, $14, $15)
            ON CONFLICT (impression_id) DO NOTHING
          `,
          [
            event.impressionId,
            eventTime,
            event.timestampMs,
            event.viewabilityMs ?? null,
            event.requestId ?? null,
            event.adUnitId ?? claims.adUnitId ?? null,
            event.adsRequestId ?? claims.adsRequestId ?? null,
            event.adInstanceId ?? claims.adInstanceId ?? null,
            claims.advertiserId ?? null,
            claims.campaignId ?? null,
            claims.creativeId ?? null,
            claims.stableIdHash ?? null,
            clientPlatform,
            clientAppVersion,
            clientSdkVersion,
          ],
        );

        if (res.rowCount === 0) continue;
        accepted += 1;

        if (claims.campaignId && claims.stableIdHash) {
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
              advertiser_id,
              campaign_id,
              creative_id,
              stable_id_hash,
              client_platform,
              client_app_version,
              client_sdk_version
            )
            VALUES ($1, $2, $3, $4::timestamptz, $5::bigint, $6, $7, $8, $9, $10, $11::uuid, $12, $13, $14, $15, $16)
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
            event.requestId ?? null,
            event.adUnitId ?? claims.adUnitId ?? null,
            event.adsRequestId ?? claims.adsRequestId ?? null,
            event.adInstanceId ?? claims.adInstanceId ?? null,
            claims.advertiserId ?? null,
            claims.campaignId ?? null,
            claims.creativeId ?? null,
            claims.stableIdHash ?? null,
            clientPlatform,
            clientAppVersion,
            clientSdkVersion,
          ],
        );
        accepted += 1;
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
              advertiser_id,
              campaign_id,
              creative_id,
              stable_id_hash,
              client_platform,
              client_app_version,
              client_sdk_version
            )
            VALUES ($1, $2, $3::timestamptz, $4::bigint, $5, $6, $7, $8, $9, $10, $11, $12::uuid, $13, $14, $15, $16, $17)
            ON CONFLICT (conversion_id) DO NOTHING
          `,
          [
            event.conversionId,
            event.clickId ?? null,
            eventTime,
            event.timestampMs,
            event.value ?? null,
            event.currency ?? null,
            event.requestId ?? null,
            event.adUnitId ?? claims.adUnitId ?? null,
            event.adsRequestId ?? claims.adsRequestId ?? null,
            event.adInstanceId ?? claims.adInstanceId ?? null,
            claims.advertiserId ?? null,
            claims.campaignId ?? null,
            claims.creativeId ?? null,
            claims.stableIdHash ?? null,
            clientPlatform,
            clientAppVersion,
            clientSdkVersion,
          ],
        );
        if (res.rowCount === 0) continue;
        accepted += 1;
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
    const token = (req.params as { token: string }).token;
    const claims = await verifyAdToken(redis, config.tokenSecret, token);
    if (!claims) return reply.status(400).send({ error: "invalid_token" });

    const tokenId = extractOpaqueTokenId(token);
    const clickId = tokenId ?? `clk_r_${crypto.randomUUID()}`;
    const nowMs = Date.now();
    const eventTime = new Date(nowMs);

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
            advertiser_id,
            campaign_id,
            creative_id,
            stable_id_hash,
            client_platform,
            client_app_version,
            client_sdk_version
          )
          VALUES ($1, $2, $3, $4::timestamptz, $5::bigint, $6, $7, $8, $9, $10, $11::uuid, $12, $13, $14, $15, $16)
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
          claims.advertiserId ?? null,
          claims.campaignId ?? null,
          claims.creativeId ?? null,
          claims.stableIdHash ?? null,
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
