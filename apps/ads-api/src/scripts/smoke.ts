import crypto from "node:crypto";
import { loadConfig } from "../config.js";
import { createDbPool } from "../db.js";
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

  const stableIdHash = pickEligibleStableId("smoke-user", config.rolloutPercent);
  const requestId = `smoke_req_${crypto.randomUUID()}`;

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

  const decideJson = JSON.parse(decideRes.payload) as {
    bazaar_content: { ads_content: { type: string; adsRequestId: string; ads: Array<{ adInstanceId: string; adDataToken: string }> } } | null;
  };
  const carousel = decideJson.bazaar_content?.ads_content ?? null;
  assert(carousel?.type === "SearchAdsCarousel", "expected SearchAdsCarousel response");
  const firstAd = carousel.ads[0];
  assert(firstAd, "expected at least 1 ad");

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
