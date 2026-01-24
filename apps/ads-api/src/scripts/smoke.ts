import crypto from "node:crypto";
import { loadConfig } from "../config.js";
import { createDbPool } from "../db.js";
import type { DbPool } from "../db.js";
import { runMigrations } from "../migrate.js";
import { createRedisClient } from "../redis.js";
import { seedIfEmpty } from "../seed.js";
import { buildServer } from "../server.js";
import { extractOpaqueTokenId } from "../token.js";

function hashToBucket(stableIdHash: string): number {
  const digest = crypto.createHash("sha256").update(stableIdHash).digest();
  const firstByte = digest[0] ?? 0;
  return firstByte % 100;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function pickEligibleStableId(prefix: string, rolloutPercent: number): string {
  if (rolloutPercent <= 0) {
    throw new Error("ADS_ROLLOUT_PERCENT is 0; set it to 100 to run smoke tests");
  }
  for (let i = 0; i < 10_000; i += 1) {
    const candidate = `${prefix}-${i}`;
    if (hashToBucket(candidate) < rolloutPercent) return candidate;
  }
  throw new Error("Failed to find stableIdHash in rollout bucket");
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDecisionNoFillReason(db: DbPool, requestId: string, expected: string): Promise<void> {
  const deadline = Date.now() + 1_000;
  while (Date.now() < deadline) {
    const res = await db.query<{ no_fill_reason: string | null }>(
      `SELECT no_fill_reason FROM ad_decisions WHERE request_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [requestId],
    );
    const got = res.rows[0]?.no_fill_reason ?? null;
    if (got === expected) return;
    await waitMs(25);
  }
  throw new Error(`expected no_fill_reason=${expected} for request_id=${requestId}`);
}

const config = loadConfig();
const db = createDbPool(config.databaseUrl);
await runMigrations(db);
await seedIfEmpty(db);
const redis = await createRedisClient(config.redisUrl);

const app = buildServer({ config, db, redis });
await app.ready();

try {
  const publisherApiKey = process.env["DEMO_PUBLISHER_API_KEY"];
  assert(publisherApiKey && publisherApiKey.trim().length, "Missing DEMO_PUBLISHER_API_KEY for smoke tests");

  // Create a dedicated publisher key and verify revoke stops serving ads.
  const pubId = `smoke_pub_${crypto.randomBytes(4).toString("hex")}`;
  const pubRes = await app.inject({
    method: "POST",
    url: "/v1/admin/publishers",
    headers: { "x-admin-api-key": config.adminApiKey },
    payload: { id: pubId, name: "Smoke Publisher" },
  });
  assert(pubRes.statusCode === 201 || pubRes.statusCode === 409, `publisher create failed: ${pubRes.statusCode}`);

  const keyRes = await app.inject({
    method: "POST",
    url: `/v1/admin/publishers/${encodeURIComponent(pubId)}/keys`,
    headers: { "x-admin-api-key": config.adminApiKey },
    payload: { name: "smoke", scopes: ["ads:decide"] },
  });
  assert(keyRes.statusCode === 201, `publisher key create failed: ${keyRes.statusCode}`);
  const keyJson = JSON.parse(keyRes.payload) as { id?: string; apiKey?: string };
  assert(keyJson.id && keyJson.apiKey, "expected publisher key id + apiKey");

  // Metrics-only key should be able to read /v1/publisher/metrics but not call /v1/ads/decide.
  const metricsKeyRes = await app.inject({
    method: "POST",
    url: `/v1/admin/publishers/${encodeURIComponent(pubId)}/keys`,
    headers: { "x-admin-api-key": config.adminApiKey },
    payload: { name: "metrics", scopes: ["ads:metrics"] },
  });
  assert(metricsKeyRes.statusCode === 201, `publisher metrics key create failed: ${metricsKeyRes.statusCode}`);
  const metricsKeyJson = JSON.parse(metricsKeyRes.payload) as { id?: string; apiKey?: string };
  assert(metricsKeyJson.id && metricsKeyJson.apiKey, "expected publisher metrics key id + apiKey");

  // Use a unique stableIdHash per run so frequency caps never make the smoke test flaky.
  const stableIdHash = pickEligibleStableId(
    `smoke-user-${crypto.randomBytes(6).toString("hex")}`,
    config.rolloutPercent,
  );
  const requestId = `smoke_req_${crypto.randomUUID()}`;
  const blockedRequestId = `smoke_req_policy_${crypto.randomUUID()}`;

  const decideRes = await app.inject({
    method: "POST",
    url: "/v1/ads/decide",
    headers: { "x-publisher-api-key": keyJson.apiKey },
    payload: {
      requestId,
      user: { stableIdHash, tier: "free", geo: { country: "US" } },
      context: { query: "best laptop for coding", surface: "search" },
      placement: { adUnitId: "search_carousel_1", format: "carousel", maxAds: 2 },
    },
  });
  assert(decideRes.statusCode === 200, `decide failed: ${decideRes.statusCode}`);

  const decideForbiddenRes = await app.inject({
    method: "POST",
    url: "/v1/ads/decide",
    headers: { "x-publisher-api-key": metricsKeyJson.apiKey },
    payload: {
      requestId: `smoke_req_forbidden_${crypto.randomUUID()}`,
      user: { stableIdHash, tier: "free", geo: { country: "US" } },
      context: { query: "best laptop for coding", surface: "search" },
      placement: { adUnitId: "search_carousel_1", format: "carousel", maxAds: 1 },
    },
  });
  assert(decideForbiddenRes.statusCode === 403, "expected metrics-only key to be forbidden on decide");

  const policyRes = await app.inject({
    method: "POST",
    url: "/v1/ads/decide",
    headers: { "x-publisher-api-key": keyJson.apiKey },
    payload: {
      requestId: blockedRequestId,
      user: { stableIdHash, tier: "free", geo: { country: "US" } },
      context: { query: "best casino online", surface: "search" },
      placement: { adUnitId: "search_carousel_1", format: "carousel", maxAds: 2 },
    },
  });
  assert(policyRes.statusCode === 200, `policy decide failed: ${policyRes.statusCode}`);
  const policyJson = JSON.parse(policyRes.payload) as {
    bazaar_content: { ads_content: unknown | null; __debug_info?: unknown } | null;
  };
  // When debug info is enabled, bazaar_content is { ads_content: null, __debug_info: {...} }
  // When disabled, bazaar_content is null. Either way, ads_content should be null.
  const policyAdsContent = policyJson.bazaar_content?.ads_content ?? null;
  assert(policyAdsContent === null, "expected policy-blocked decide to return ads_content=null");
  await waitForDecisionNoFillReason(db, blockedRequestId, "policy_blocked_query");

  const policyAuditRes = await app.inject({
    method: "GET",
    url: `/v1/admin/audit/request/${encodeURIComponent(blockedRequestId)}`,
    headers: { "x-admin-api-key": config.adminApiKey },
  });
  assert(policyAuditRes.statusCode === 200, `policy audit failed: ${policyAuditRes.statusCode}`);
  const policyAuditJson = JSON.parse(policyAuditRes.payload) as {
    decision?: { queryPolicy?: { allowed?: boolean; reasonCodes?: unknown } | null } | null;
  };
  const reasonCodes = policyAuditJson.decision?.queryPolicy?.reasonCodes;
  const rc = Array.isArray(reasonCodes) ? reasonCodes : [];
  assert(rc.includes("blocked_keyword:casino"), "expected audit to include blocked_keyword:casino");

  const decideJson = JSON.parse(decideRes.payload) as {
    bazaar_content:
      | {
          ads_content: { type: string; adsRequestId: string; ads: Array<{ adInstanceId: string; adDataToken: string }> };
        }
      | null;
  };
  const carousel = decideJson.bazaar_content?.ads_content ?? null;
  assert(carousel?.type === "SearchAdsCarousel", "expected SearchAdsCarousel response");
  const firstAd = carousel.ads[0];
  assert(firstAd, "expected at least 1 ad");

  // Audit endpoint should show decision + servedAds row(s) for this adsRequestId.
  const auditRes = await app.inject({
    method: "GET",
    url: `/v1/admin/audit/ads-request/${encodeURIComponent(carousel.adsRequestId)}`,
    headers: { "x-admin-api-key": config.adminApiKey },
  });
  assert(auditRes.statusCode === 200, `audit failed: ${auditRes.statusCode}`);
  const auditJson = JSON.parse(auditRes.payload) as { servedAds?: unknown[] };
  assert(Array.isArray(auditJson.servedAds) && auditJson.servedAds.length > 0, "expected servedAds in audit");

  const token = firstAd.adDataToken;
  const tokenId = extractOpaqueTokenId(token);
  assert(tokenId, "expected opaque adDataToken (tokenId.sig)");

  const impressionId = `imp_smoke_${crypto.randomUUID()}`;
  const clickId = tokenId;

  const impRes = await app.inject({
    method: "POST",
    url: "/v1/ads/events",
    payload: {
      events: [
        {
          type: "impression",
          timestampMs: Date.now(),
          impressionId,
          viewabilityMs: 500,
          adDataToken: token,
          requestId,
          adUnitId: "search_carousel_1",
          adsRequestId: carousel.adsRequestId,
          adInstanceId: firstAd.adInstanceId,
          client: { platform: "server", sdkVersion: "smoke" },
        },
      ],
    },
  });
  assert(impRes.statusCode === 200, `impression ingest failed: ${impRes.statusCode}`);

  const clickRes = await app.inject({
    method: "POST",
    url: "/v1/ads/events",
    payload: {
      events: [
        {
          type: "click",
          timestampMs: Date.now(),
          clickId,
          impressionId,
          adDataToken: token,
          requestId,
          adUnitId: "search_carousel_1",
          adsRequestId: carousel.adsRequestId,
          adInstanceId: firstAd.adInstanceId,
          client: { platform: "server", sdkVersion: "smoke" },
        },
      ],
    },
  });
  assert(clickRes.statusCode === 200, `click ingest failed: ${clickRes.statusCode}`);

  const redirectRes = await app.inject({
    method: "GET",
    url: `/r/${encodeURIComponent(token)}`,
  });
  assert(redirectRes.statusCode === 302, `redirect failed: ${redirectRes.statusCode}`);

  // Redirect click persistence is intentionally async. Give it a moment.
  await waitMs(50);

  // Publisher metrics should be available for the same publisher key.
  const pubMetricsRes = await app.inject({
    method: "GET",
    url: "/v1/publisher/metrics?hours=1",
    headers: { "x-publisher-api-key": keyJson.apiKey },
  });
  assert(pubMetricsRes.statusCode === 403, "expected decide-only key to be forbidden on publisher metrics");

  // Metrics-only key can read publisher metrics too.
  const pubMetricsRes2 = await app.inject({
    method: "GET",
    url: "/v1/publisher/metrics?hours=1",
    headers: { "x-publisher-api-key": metricsKeyJson.apiKey },
  });
  assert(pubMetricsRes2.statusCode === 200, `publisher metrics (metrics key) failed: ${pubMetricsRes2.statusCode}`);
  const pubMetricsJson2 = JSON.parse(pubMetricsRes2.payload) as {
    publisherId?: string;
    decisions?: { total?: number };
    events?: { impressions?: number };
  };
  assert(pubMetricsJson2.publisherId === pubId, "expected publisher metrics to be scoped to the created publisher");
  assert((pubMetricsJson2.decisions?.total ?? 0) >= 1, "expected publisher decisions total >= 1");
  assert((pubMetricsJson2.events?.impressions ?? 0) >= 1, "expected publisher impressions >= 1");

  const clickCount = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM ad_clicks WHERE click_id = $1 OR token_id = $1`,
    [tokenId],
  );
  assert(Number(clickCount.rows[0]?.count ?? "0") === 1, "expected 1 click row (deduped)");

  const clickRow = await db.query<{ impression_id: string | null }>(
    `SELECT impression_id FROM ad_clicks WHERE click_id = $1`,
    [tokenId],
  );
  assert(clickRow.rows[0]?.impression_id === impressionId, "expected click.impression_id to match");

  const conversionId = `conv_smoke_${crypto.randomUUID()}`;
  const convRes = await app.inject({
    method: "POST",
    url: "/v1/ads/conversions",
    headers: { "x-admin-api-key": config.adminApiKey },
    payload: {
      conversionId,
      clickId: tokenId,
      timestampMs: Date.now(),
      value: 1.23,
      currency: "USD",
      metadata: { source: "smoke" },
    },
  });
  assert(convRes.statusCode === 200, `conversion failed: ${convRes.statusCode}`);
  const convJson = JSON.parse(convRes.payload) as { accepted: boolean; attributed: boolean };
  assert(convJson.accepted, "expected conversion accepted");
  assert(convJson.attributed, "expected conversion attributed");

  const convRow = await db.query<{ click_id: string | null }>(
    `SELECT click_id FROM ad_conversions WHERE conversion_id = $1`,
    [conversionId],
  );
  assert(convRow.rows[0]?.click_id === tokenId, "expected conversion.click_id to match");

  const revokeRes = await app.inject({
    method: "POST",
    url: `/v1/admin/publishers/${encodeURIComponent(pubId)}/keys/${encodeURIComponent(keyJson.id)}/revoke`,
    headers: { "x-admin-api-key": config.adminApiKey },
  });
  assert(revokeRes.statusCode === 200, `revoke failed: ${revokeRes.statusCode}`);

  const decideAfterRevoke = await app.inject({
    method: "POST",
    url: "/v1/ads/decide",
    headers: { "x-publisher-api-key": keyJson.apiKey },
    payload: {
      requestId: `smoke_req_revoke_${crypto.randomUUID()}`,
      user: { stableIdHash, tier: "free", geo: { country: "US" } },
      context: { query: "best laptop for coding", surface: "search" },
      placement: { adUnitId: "search_carousel_1", format: "carousel", maxAds: 2 },
    },
  });
  assert(decideAfterRevoke.statusCode === 401, `expected 401 after revoke, got ${decideAfterRevoke.statusCode}`);

  console.log("[ads-api] smoke ok");
} finally {
  await app.close();
  await redis.quit();
  await db.end();
}
