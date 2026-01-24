import type { FastifyInstance } from "fastify";
import type { AdsApiConfig } from "./config.js";
import type { DbPool } from "./db.js";
import { getAdminKeyFromHeaders } from "./auth.js";
import crypto from "node:crypto";
import { hashApiKey } from "./publishers.js";
import { detectFormat, ingestOffers, offersFromCsv, offersFromJson } from "./scripts/offers-ingest.js";

export type AdminDeps = {
  config: AdsApiConfig;
  db: DbPool;
};

function requireObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("expected_object");
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`invalid_${field}`);
  }
  return value.trim();
}

function optionalString(value: unknown): string | null {
  if (value === undefined) return null;
  if (value === null) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function optionalNullableString(body: Record<string, unknown>, field: string): string | null | undefined {
  // undefined: not provided; null: explicitly null; string: non-empty trimmed.
  if (!Object.prototype.hasOwnProperty.call(body, field)) return undefined;
  const v = body[field];
  if (v === null) return null;
  return optionalString(v);
}

function optionalStringArray(value: unknown): string[] | null {
  if (value === undefined) return null;
  if (value === null) return null;
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed) out.push(trimmed);
  }
  return out;
}

function optionalInt(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.trunc(num);
}

function optionalBigInt(value: unknown): bigint | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value)) return BigInt(Math.trunc(value));
  if (typeof value === "string" && value.trim().length) {
    try {
      return BigInt(value.trim());
    } catch {
      return null;
    }
  }
  return null;
}

function optionalIsoDate(value: unknown): string | null {
  const str = optionalString(value);
  if (!str) return null;
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function requireUrlString(value: unknown, field: string): string {
  const url = requireString(value, field);
  try {
    // eslint-disable-next-line no-new
    new URL(url);
  } catch {
    throw new Error(`invalid_${field}_url`);
  }
  return url;
}

export function registerAdminRoutes(app: FastifyInstance, deps: AdminDeps) {
  const { config, db } = deps;

  void app.register(
    async (admin) => {
      admin.addHook("onRequest", async (req, reply) => {
        const key = getAdminKeyFromHeaders(req.headers);
        if (!key || key !== config.adminApiKey) {
          return reply.status(401).send({ error: "unauthorized" });
        }
      });

      admin.get("/metrics", async (req) => {
        const query = req.query as { hours?: string };
        const hoursRaw = typeof query.hours === "string" ? Number(query.hours) : 24;
        const hours = Number.isFinite(hoursRaw) ? Math.min(168, Math.max(1, Math.trunc(hoursRaw))) : 24;
        const since = new Date(Date.now() - hours * 60 * 60 * 1000);

        const decisionsAgg = await db.query<{ total: string; filled: string }>(
          `
            SELECT
              COUNT(*)::text AS total,
              COALESCE(SUM(CASE WHEN returned_ads > 0 THEN 1 ELSE 0 END), 0)::text AS filled
            FROM ad_decisions
            WHERE created_at >= $1::timestamptz
          `,
          [since],
        );
        const decisionsTotal = Number(decisionsAgg.rows[0]?.total ?? "0");
        const decisionsFilled = Number(decisionsAgg.rows[0]?.filled ?? "0");

        const noFillReasonsAgg = await db.query<{ no_fill_reason: string | null; count: string }>(
          `
            SELECT no_fill_reason, COUNT(*)::text AS count
            FROM ad_decisions
            WHERE created_at >= $1::timestamptz AND returned_ads = 0
            GROUP BY no_fill_reason
            ORDER BY COUNT(*) DESC
          `,
          [since],
        );

        const impressionsAgg = await db.query<{ count: string }>(
          `
            SELECT COUNT(*)::text AS count
            FROM ad_impressions
            WHERE event_time >= $1::timestamptz
          `,
          [since],
        );
        const clicksAgg = await db.query<{ count: string }>(
          `
            SELECT COUNT(*)::text AS count
            FROM ad_clicks
            WHERE event_time >= $1::timestamptz
          `,
          [since],
        );
        const conversionsAgg = await db.query<{ count: string }>(
          `
            SELECT COUNT(*)::text AS count
            FROM ad_conversions
            WHERE event_time >= $1::timestamptz
          `,
          [since],
        );

        const impressions = Number(impressionsAgg.rows[0]?.count ?? "0");
        const clicks = Number(clicksAgg.rows[0]?.count ?? "0");
        const conversions = Number(conversionsAgg.rows[0]?.count ?? "0");

        const byCampaign = await db.query(
          `
            SELECT
              c.id::text AS campaign_id,
              c.name AS campaign_name,
              c.source AS source,
              c.status AS status,
              a.id AS advertiser_id,
              a.name AS advertiser_name,
              COALESCE(i.impressions, 0)::int AS impressions,
              COALESCE(k.clicks, 0)::int AS clicks
            FROM campaigns c
            JOIN advertisers a ON a.id = c.advertiser_id
            LEFT JOIN (
              SELECT campaign_id, COUNT(*) AS impressions
              FROM ad_impressions
              WHERE event_time >= $1::timestamptz AND campaign_id IS NOT NULL
              GROUP BY campaign_id
            ) i ON i.campaign_id = c.id
            LEFT JOIN (
              SELECT campaign_id, COUNT(*) AS clicks
              FROM ad_clicks
              WHERE event_time >= $1::timestamptz AND campaign_id IS NOT NULL
              GROUP BY campaign_id
            ) k ON k.campaign_id = c.id
            ORDER BY impressions DESC, clicks DESC, c.created_at DESC
          `,
          [since],
        );

        const adUnitsMap = new Map<
          string,
          { adUnitId: string; requests: number; filled: number; impressions: number; clicks: number }
        >();

        const decisionsByAdUnit = await db.query<{ ad_unit_id: string | null; total: string; filled: string }>(
          `
            SELECT
              ad_unit_id,
              COUNT(*)::text AS total,
              COALESCE(SUM(CASE WHEN returned_ads > 0 THEN 1 ELSE 0 END), 0)::text AS filled
            FROM ad_decisions
            WHERE created_at >= $1::timestamptz
            GROUP BY ad_unit_id
          `,
          [since],
        );
        for (const row of decisionsByAdUnit.rows) {
          const adUnitId = row.ad_unit_id ?? "(unknown)";
          adUnitsMap.set(adUnitId, {
            adUnitId,
            requests: Number(row.total ?? "0"),
            filled: Number(row.filled ?? "0"),
            impressions: 0,
            clicks: 0,
          });
        }

        const impressionsByAdUnit = await db.query<{ ad_unit_id: string | null; count: string }>(
          `
            SELECT ad_unit_id, COUNT(*)::text AS count
            FROM ad_impressions
            WHERE event_time >= $1::timestamptz
            GROUP BY ad_unit_id
          `,
          [since],
        );
        for (const row of impressionsByAdUnit.rows) {
          const adUnitId = row.ad_unit_id ?? "(unknown)";
          const cur = adUnitsMap.get(adUnitId) ?? {
            adUnitId,
            requests: 0,
            filled: 0,
            impressions: 0,
            clicks: 0,
          };
          cur.impressions = Number(row.count ?? "0");
          adUnitsMap.set(adUnitId, cur);
        }

        const clicksByAdUnit = await db.query<{ ad_unit_id: string | null; count: string }>(
          `
            SELECT ad_unit_id, COUNT(*)::text AS count
            FROM ad_clicks
            WHERE event_time >= $1::timestamptz
            GROUP BY ad_unit_id
          `,
          [since],
        );
        for (const row of clicksByAdUnit.rows) {
          const adUnitId = row.ad_unit_id ?? "(unknown)";
          const cur = adUnitsMap.get(adUnitId) ?? {
            adUnitId,
            requests: 0,
            filled: 0,
            impressions: 0,
            clicks: 0,
          };
          cur.clicks = Number(row.count ?? "0");
          adUnitsMap.set(adUnitId, cur);
        }

        return {
          windowHours: hours,
          since: since.toISOString(),
          decisions: {
            total: decisionsTotal,
            filled: decisionsFilled,
            fillRate: decisionsTotal > 0 ? decisionsFilled / decisionsTotal : 0,
          },
          noFillReasons: noFillReasonsAgg.rows.map((r) => ({
            reason: r.no_fill_reason ?? "unknown",
            count: Number(r.count ?? "0"),
          })),
          events: {
            impressions,
            clicks,
            conversions,
            ctr: impressions > 0 ? clicks / impressions : 0,
          },
          campaigns: byCampaign.rows.map((r) => {
            const imps = Number(r.impressions ?? 0);
            const clks = Number(r.clicks ?? 0);
            return {
              campaignId: r.campaign_id as string,
              campaignName: r.campaign_name as string,
              source: r.source as string,
              status: r.status as string,
              advertiserId: r.advertiser_id as string,
              advertiserName: r.advertiser_name as string,
              impressions: imps,
              clicks: clks,
              ctr: imps > 0 ? clks / imps : 0,
            };
          }),
          adUnits: Array.from(adUnitsMap.values()).map((row) => ({
            ...row,
            fillRate: row.requests > 0 ? row.filled / row.requests : 0,
            ctr: row.impressions > 0 ? row.clicks / row.impressions : 0,
          })),
        };
      });

      // Publishers (tenancy)
      admin.get("/publishers", async () => {
        const res = await db.query(
          `SELECT id, name, created_at, updated_at FROM publishers ORDER BY created_at DESC`,
        );
        return {
          publishers: res.rows.map((r) => ({
            id: r.id as string,
            name: r.name as string,
            createdAt: (r.created_at as Date).toISOString(),
            updatedAt: (r.updated_at as Date).toISOString(),
          })),
        };
      });

      admin.post("/publishers", async (req, reply) => {
        try {
          const body = requireObject(req.body);
          const id = requireString(body["id"], "id");
          const name = requireString(body["name"], "name");
          const res = await db.query(
            `
              INSERT INTO publishers (id, name)
              VALUES ($1, $2)
              ON CONFLICT (id) DO NOTHING
              RETURNING id
            `,
            [id, name],
          );
          if (res.rowCount === 0) return reply.status(409).send({ error: "already_exists" });
          return reply.status(201).send({ id });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.get("/publishers/:id/keys", async (req, reply) => {
        const params = req.params as { id?: string };
        const publisherId = params.id;
        if (!publisherId) return reply.status(400).send({ error: "invalid_request" });
        const res = await db.query(
          `
            SELECT id::text, name, scopes, last_used_at, created_at, revoked_at
            FROM publisher_api_keys
            WHERE publisher_id = $1
            ORDER BY created_at DESC
          `,
          [publisherId],
        );
        return {
          keys: res.rows.map((r) => ({
            id: r.id as string,
            name: r.name as string,
            scopes: (r.scopes as string[] | null) ?? [],
            lastUsedAt: (r.last_used_at as Date | null)?.toISOString() ?? null,
            createdAt: (r.created_at as Date).toISOString(),
            revokedAt: (r.revoked_at as Date | null)?.toISOString() ?? null,
          })),
        };
      });

      admin.post("/publishers/:id/keys", async (req, reply) => {
        try {
          const params = req.params as { id?: string };
          const publisherId = requireString(params.id, "id");
          const body = requireObject(req.body ?? {});
          const name = optionalString(body["name"]) ?? "default";
          const scopes = optionalStringArray(body["scopes"]) ?? ["ads:decide"];

          const apiKey = `pub_${crypto.randomBytes(24).toString("base64url")}`;
          const keyHash = hashApiKey(apiKey);

          const res = await db.query<{ id: string }>(
            `
              INSERT INTO publisher_api_keys (publisher_id, name, key_hash, scopes)
              VALUES ($1, $2, $3, $4::text[])
              RETURNING id::text
            `,
            [publisherId, name, keyHash, scopes],
          );

          return reply.status(201).send({ id: res.rows[0]?.id, apiKey });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.post("/publishers/:id/keys/:keyId/revoke", async (req, reply) => {
        const params = req.params as { id?: string; keyId?: string };
        const publisherId = requireString(params.id, "id");
        const keyId = requireString(params.keyId, "keyId");
        const res = await db.query(
          `
            UPDATE publisher_api_keys
            SET revoked_at = COALESCE(revoked_at, now())
            WHERE publisher_id = $1 AND id = $2::uuid
            RETURNING id::text, revoked_at
          `,
          [publisherId, keyId],
        );
        if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
        return reply.send({
          id: res.rows[0]?.id as string,
          revokedAt: (res.rows[0]?.revoked_at as Date).toISOString(),
        });
      });

      admin.post("/publishers/:id/keys/:keyId/unrevoke", async (req, reply) => {
        const params = req.params as { id?: string; keyId?: string };
        const publisherId = requireString(params.id, "id");
        const keyId = requireString(params.keyId, "keyId");
        const res = await db.query(
          `
            UPDATE publisher_api_keys
            SET revoked_at = NULL
            WHERE publisher_id = $1 AND id = $2::uuid
            RETURNING id::text
          `,
          [publisherId, keyId],
        );
        if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
        return reply.send({ id: res.rows[0]?.id as string });
      });

      // Advertisers
      admin.get("/advertisers", async () => {
        const res = await db.query(
          "SELECT id, name, url, favicon_url, created_at, updated_at FROM advertisers ORDER BY id ASC",
        );
        return {
          advertisers: res.rows.map((r) => ({
            id: r.id as string,
            name: r.name as string,
            url: (r.url as string | null) ?? null,
            faviconUrl: (r.favicon_url as string | null) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
            updatedAt: (r.updated_at as Date).toISOString(),
          })),
        };
      });

      admin.post("/advertisers", async (req, reply) => {
        try {
          const body = requireObject(req.body);
          const id = requireString(body["id"], "id");
          const name = requireString(body["name"], "name");
          const url = optionalString(body["url"]);
          const faviconUrl = optionalString(body["faviconUrl"]);
          const publisherId = optionalNullableString(body, "publisherId");

          const res = await db.query(
            `
              INSERT INTO advertisers (id, name, url, favicon_url, publisher_id)
              VALUES ($1, $2, $3, $4, $5)
              ON CONFLICT (id) DO NOTHING
              RETURNING id
            `,
            [id, name, url, faviconUrl, publisherId === undefined ? "demo" : publisherId],
          );
          if (res.rowCount === 0) return reply.status(409).send({ error: "already_exists" });
          return reply.status(201).send({ id });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.put("/advertisers/:id", async (req, reply) => {
        try {
          const params = req.params as { id?: string };
          const id = requireString(params.id, "id");
          const body = requireObject(req.body);
          const name = requireString(body["name"], "name");
          const url = optionalString(body["url"]);
          const faviconUrl = optionalString(body["faviconUrl"]);
          const publisherId = optionalNullableString(body, "publisherId");

          const res = await db.query(
            `
              UPDATE advertisers
              SET
                name = $2,
                url = $3,
                favicon_url = $4,
                publisher_id = COALESCE($5::text, publisher_id),
                updated_at = now()
              WHERE id = $1
              RETURNING id
            `,
            [id, name, url, faviconUrl, publisherId === undefined ? null : publisherId],
          );
          if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
          return reply.send({ id });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.delete("/advertisers/:id", async (req, reply) => {
        const params = req.params as { id?: string };
        const id = params.id;
        if (!id) return reply.status(400).send({ error: "invalid_request" });
        const res = await db.query("DELETE FROM advertisers WHERE id = $1 RETURNING id", [id]);
        if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
        return reply.status(204).send();
      });

      // Campaigns
      admin.get("/campaigns", async (req) => {
        const q = req.query as { advertiserId?: string };
        const advertiserId = typeof q.advertiserId === "string" ? q.advertiserId : null;
        const res = await db.query(
          `
            SELECT
              id::text, advertiser_id, name, source, status, priority,
              start_at, end_at, allowed_countries, daily_budget_micros, total_budget_micros,
              created_at, updated_at
            FROM campaigns
            WHERE ($1::text IS NULL OR advertiser_id = $1)
            ORDER BY created_at DESC
          `,
          [advertiserId],
        );
        return {
          campaigns: res.rows.map((r) => ({
            id: r.id as string,
            advertiserId: r.advertiser_id as string,
            name: r.name as string,
            source: r.source as string,
            status: r.status as string,
            priority: r.priority as number,
            startAt: (r.start_at as Date | null)?.toISOString() ?? null,
            endAt: (r.end_at as Date | null)?.toISOString() ?? null,
            allowedCountries: (r.allowed_countries as string[] | null) ?? null,
            dailyBudgetMicros: (r.daily_budget_micros as string | null) ?? null,
            totalBudgetMicros: (r.total_budget_micros as string | null) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
            updatedAt: (r.updated_at as Date).toISOString(),
          })),
        };
      });

      admin.post("/campaigns", async (req, reply) => {
        try {
          const body = requireObject(req.body);
          const advertiserId = requireString(body["advertiserId"], "advertiserId");
          const name = requireString(body["name"], "name");
          const source = optionalString(body["source"]) ?? "direct";
          const status = optionalString(body["status"]) ?? "draft";
          const priority = optionalInt(body["priority"]) ?? 100;
          const startAt = optionalIsoDate(body["startAt"]);
          const endAt = optionalIsoDate(body["endAt"]);
          const allowedCountries = optionalStringArray(body["allowedCountries"]);
          const dailyBudgetMicros = optionalBigInt(body["dailyBudgetMicros"]);
          const totalBudgetMicros = optionalBigInt(body["totalBudgetMicros"]);
          const publisherIdExplicit = optionalNullableString(body, "publisherId");

          const advRes = await db.query<{ publisher_id: string | null }>(
            `SELECT publisher_id FROM advertisers WHERE id = $1`,
            [advertiserId],
          );
          const advertiserPublisherId = advRes.rows[0]?.publisher_id ?? null;
          const publisherId =
            source === "network"
              ? null
              : publisherIdExplicit === undefined
                ? advertiserPublisherId ?? "demo"
                : publisherIdExplicit ?? advertiserPublisherId ?? "demo";

          const res = await db.query<{ id: string }>(
            `
              INSERT INTO campaigns (
                advertiser_id, publisher_id, name, source, status, priority, start_at, end_at, allowed_countries,
                daily_budget_micros, total_budget_micros
              )
              VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz, $9::text[], $10::bigint, $11::bigint)
              RETURNING id::text
            `,
            [
              advertiserId,
              publisherId,
              name,
              source,
              status,
              priority,
              startAt,
              endAt,
              allowedCountries,
              dailyBudgetMicros?.toString() ?? null,
              totalBudgetMicros?.toString() ?? null,
            ],
          );
          const id = res.rows[0]?.id;
          return reply.status(201).send({ id });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.put("/campaigns/:id", async (req, reply) => {
        try {
          const params = req.params as { id?: string };
          const id = requireString(params.id, "id");
          const body = requireObject(req.body);

          const advertiserId = requireString(body["advertiserId"], "advertiserId");
          const name = requireString(body["name"], "name");
          const source = optionalString(body["source"]) ?? "direct";
          const status = optionalString(body["status"]) ?? "draft";
          const priority = optionalInt(body["priority"]) ?? 100;
          const startAt = optionalIsoDate(body["startAt"]);
          const endAt = optionalIsoDate(body["endAt"]);
          const allowedCountries = optionalStringArray(body["allowedCountries"]);
          const dailyBudgetMicros = optionalBigInt(body["dailyBudgetMicros"]);
          const totalBudgetMicros = optionalBigInt(body["totalBudgetMicros"]);
          const publisherIdExplicit = optionalNullableString(body, "publisherId");

          const advRes = await db.query<{ publisher_id: string | null }>(
            `SELECT publisher_id FROM advertisers WHERE id = $1`,
            [advertiserId],
          );
          const advertiserPublisherId = advRes.rows[0]?.publisher_id ?? null;
          const publisherId =
            source === "network"
              ? null
              : publisherIdExplicit === undefined
                ? advertiserPublisherId ?? "demo"
                : publisherIdExplicit ?? advertiserPublisherId ?? "demo";

          const res = await db.query(
            `
              UPDATE campaigns
              SET
                advertiser_id = $2,
                publisher_id = $3,
                name = $4,
                source = $5,
                status = $6,
                priority = $7,
                start_at = $8::timestamptz,
                end_at = $9::timestamptz,
                allowed_countries = $10::text[],
                daily_budget_micros = $11::bigint,
                total_budget_micros = $12::bigint,
                updated_at = now()
              WHERE id = $1::uuid
              RETURNING id
            `,
            [
              id,
              advertiserId,
              publisherId,
              name,
              source,
              status,
              priority,
              startAt,
              endAt,
              allowedCountries,
              dailyBudgetMicros?.toString() ?? null,
              totalBudgetMicros?.toString() ?? null,
            ],
          );
          if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
          return reply.send({ id });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.delete("/campaigns/:id", async (req, reply) => {
        const params = req.params as { id?: string };
        const id = params.id;
        if (!id) return reply.status(400).send({ error: "invalid_request" });
        const res = await db.query("DELETE FROM campaigns WHERE id = $1::uuid RETURNING id", [id]);
        if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
        return reply.status(204).send();
      });

      // Creatives
      admin.get("/creatives", async (req) => {
        const q = req.query as { campaignId?: string; advertiserId?: string };
        const campaignId = typeof q.campaignId === "string" ? q.campaignId : null;
        const advertiserId = typeof q.advertiserId === "string" ? q.advertiserId : null;
        const res = await db.query(
          `
            SELECT
              id, campaign_id::text, advertiser_id, status,
              company_name, title, body, image_url, favicon_url, target_url, keywords,
              created_at, updated_at
            FROM creatives
            WHERE
              ($1::text IS NULL OR campaign_id = $1::uuid)
              AND ($2::text IS NULL OR advertiser_id = $2)
            ORDER BY created_at DESC
          `,
          [campaignId, advertiserId],
        );
        return {
          creatives: res.rows.map((r) => ({
            id: r.id as string,
            campaignId: r.campaign_id as string,
            advertiserId: r.advertiser_id as string,
            status: r.status as string,
            companyName: (r.company_name as string | null) ?? null,
            title: r.title as string,
            body: (r.body as string | null) ?? null,
            imageUrl: (r.image_url as string | null) ?? null,
            faviconUrl: (r.favicon_url as string | null) ?? null,
            targetUrl: r.target_url as string,
            keywords: (r.keywords as string[]) ?? [],
            createdAt: (r.created_at as Date).toISOString(),
            updatedAt: (r.updated_at as Date).toISOString(),
          })),
        };
      });

      admin.post("/creatives", async (req, reply) => {
        try {
          const body = requireObject(req.body);
          const id = requireString(body["id"], "id");
          const campaignId = requireString(body["campaignId"], "campaignId");
          const advertiserId = requireString(body["advertiserId"], "advertiserId");
          const status = optionalString(body["status"]) ?? "active";
          const companyName = optionalString(body["companyName"]);
          const title = requireString(body["title"], "title");
          const bodyText = optionalString(body["body"]);
          const imageUrl = optionalString(body["imageUrl"]);
          const faviconUrl = optionalString(body["faviconUrl"]);
          const targetUrl = requireString(body["targetUrl"], "targetUrl");
          const keywords = optionalStringArray(body["keywords"]) ?? [];

          const campRes = await db.query<{ publisher_id: string | null }>(
            `SELECT publisher_id FROM campaigns WHERE id = $1::uuid`,
            [campaignId],
          );
          const publisherId = campRes.rows[0]?.publisher_id ?? null;

          const res = await db.query(
            `
              INSERT INTO creatives (
                id, campaign_id, advertiser_id, publisher_id, status,
                company_name, title, body, image_url, favicon_url, target_url, keywords
              )
              VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::text[])
              ON CONFLICT (id) DO NOTHING
              RETURNING id
            `,
            [
              id,
              campaignId,
              advertiserId,
              publisherId,
              status,
              companyName,
              title,
              bodyText,
              imageUrl,
              faviconUrl,
              targetUrl,
              keywords,
            ],
          );
          if (res.rowCount === 0) return reply.status(409).send({ error: "already_exists" });
          return reply.status(201).send({ id });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.put("/creatives/:id", async (req, reply) => {
        try {
          const params = req.params as { id?: string };
          const id = requireString(params.id, "id");
          const body = requireObject(req.body);
          const campaignId = requireString(body["campaignId"], "campaignId");
          const advertiserId = requireString(body["advertiserId"], "advertiserId");
          const status = optionalString(body["status"]) ?? "active";
          const companyName = optionalString(body["companyName"]);
          const title = requireString(body["title"], "title");
          const bodyText = optionalString(body["body"]);
          const imageUrl = optionalString(body["imageUrl"]);
          const faviconUrl = optionalString(body["faviconUrl"]);
          const targetUrl = requireString(body["targetUrl"], "targetUrl");
          const keywords = optionalStringArray(body["keywords"]) ?? [];

          const campRes = await db.query<{ publisher_id: string | null }>(
            `SELECT publisher_id FROM campaigns WHERE id = $1::uuid`,
            [campaignId],
          );
          const publisherId = campRes.rows[0]?.publisher_id ?? null;

          const res = await db.query(
            `
              UPDATE creatives
              SET
                campaign_id = $2::uuid,
                advertiser_id = $3,
                publisher_id = $4,
                status = $5,
                company_name = $6,
                title = $7,
                body = $8,
                image_url = $9,
                favicon_url = $10,
                target_url = $11,
                keywords = $12::text[],
                updated_at = now()
              WHERE id = $1
              RETURNING id
            `,
            [
              id,
              campaignId,
              advertiserId,
              publisherId,
              status,
              companyName,
              title,
              bodyText,
              imageUrl,
              faviconUrl,
              targetUrl,
              keywords,
            ],
          );
          if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
          return reply.send({ id });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.delete("/creatives/:id", async (req, reply) => {
        const params = req.params as { id?: string };
        const id = params.id;
        if (!id) return reply.status(400).send({ error: "invalid_request" });
        const res = await db.query("DELETE FROM creatives WHERE id = $1 RETURNING id", [id]);
        if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
        return reply.status(204).send();
      });

      // Offer sources (feed ingestion)
      admin.get("/offer-sources", async (req) => {
        const q = req.query as { publisherId?: string; status?: string };
        const publisherId = typeof q.publisherId === "string" ? q.publisherId : null;
        const status = typeof q.status === "string" ? q.status : null;

        const res = await db.query(
          `
            SELECT
              id::text,
              publisher_id,
              source_id,
              url,
              status,
              etag,
              last_modified,
              last_checked_at,
              last_ingested_at,
              last_ingested_count,
              last_error,
              created_at,
              updated_at
            FROM offer_sources
            WHERE
              ($1::text IS NULL OR publisher_id = $1::text)
              AND ($2::text IS NULL OR status = $2::text)
            ORDER BY created_at DESC
          `,
          [publisherId, status],
        );

        return {
          offerSources: res.rows.map((r) => ({
            id: r.id as string,
            publisherId: (r.publisher_id as string | null) ?? null,
            scope: ((r.publisher_id as string | null) ?? null) ? "direct" : "network",
            sourceId: r.source_id as string,
            url: r.url as string,
            status: r.status as string,
            etag: (r.etag as string | null) ?? null,
            lastModified: (r.last_modified as string | null) ?? null,
            lastCheckedAt: (r.last_checked_at as Date | null)?.toISOString() ?? null,
            lastIngestedAt: (r.last_ingested_at as Date | null)?.toISOString() ?? null,
            lastIngestedCount: (r.last_ingested_count as number | null) ?? null,
            lastError: (r.last_error as string | null) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
            updatedAt: (r.updated_at as Date).toISOString(),
          })),
        };
      });

      admin.post("/offer-sources", async (req, reply) => {
        try {
          const body = requireObject(req.body);
          const sourceId = requireString(body["sourceId"], "sourceId");
          const url = requireUrlString(body["url"], "url");
          const status = optionalString(body["status"]) ?? "active";
          const publisherId = optionalNullableString(body, "publisherId");

          if (!["active", "paused"].includes(status)) throw new Error("invalid_status");

          const res = await db.query<{ id: string }>(
            `
              INSERT INTO offer_sources (publisher_id, source_id, url, status)
              VALUES ($1, $2, $3, $4)
              RETURNING id::text
            `,
            [publisherId === undefined ? null : publisherId, sourceId, url, status],
          );

          const id = res.rows[0]?.id;
          return reply.status(201).send({ id });
        } catch (err) {
          const msg = String(err);
          if (msg.includes("offer_sources_unique")) return reply.status(409).send({ error: "already_exists" });
          return reply.status(400).send({ error: "invalid_request", message: msg });
        }
      });

      admin.put("/offer-sources/:id", async (req, reply) => {
        try {
          const params = req.params as { id?: string };
          const id = requireString(params.id, "id");
          const body = requireObject(req.body);
          const url = body["url"] !== undefined ? requireUrlString(body["url"], "url") : null;
          const status = body["status"] !== undefined ? requireString(body["status"], "status") : null;
          if (status !== null && !["active", "paused"].includes(status)) throw new Error("invalid_status");

          const res = await db.query(
            `
              UPDATE offer_sources
              SET
                url = COALESCE($2::text, url),
                status = COALESCE($3::text, status),
                updated_at = now()
              WHERE id = $1::uuid
              RETURNING id
            `,
            [id, url, status],
          );
          if (res.rowCount === 0) return reply.status(404).send({ error: "not_found" });
          return reply.send({ id });
        } catch (err) {
          return reply.status(400).send({ error: "invalid_request", message: String(err) });
        }
      });

      admin.post("/offer-sources/:id/run", async (req, reply) => {
        const params = req.params as { id?: string };
        const id = params.id;
        if (!id) return reply.status(400).send({ error: "invalid_request" });

        const srcRes = await db.query<{
          publisher_id: string | null;
          source_id: string;
          url: string;
          status: string;
          etag: string | null;
          last_modified: string | null;
        }>(
          `
            SELECT publisher_id, source_id, url, status, etag, last_modified
            FROM offer_sources
            WHERE id = $1::uuid
          `,
          [id],
        );
        const src = srcRes.rows[0];
        if (!src) return reply.status(404).send({ error: "not_found" });

        const now = new Date();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10_000);

        try {
          const headers: Record<string, string> = {};
          if (src.etag) headers["if-none-match"] = src.etag;
          if (src.last_modified) headers["if-modified-since"] = src.last_modified;

          const res = await fetch(src.url, { signal: controller.signal, headers });
          const etag = res.headers.get("etag");
          const lastModified = res.headers.get("last-modified");

          if (res.status === 304) {
            await db.query(
              `
                UPDATE offer_sources
                SET
                  last_checked_at = $2::timestamptz,
                  last_error = NULL,
                  updated_at = now()
                WHERE id = $1::uuid
              `,
              [id, now.toISOString()],
            );
            return reply.send({ id, status: "not_modified" });
          }

          if (!res.ok) throw new Error(`fetch_failed:${res.status}`);
          const text = await res.text();
          const format = detectFormat(src.url, text);
          const offers = format === "csv" ? offersFromCsv(text) : offersFromJson(text);
          await ingestOffers({ offers, sourceId: src.source_id, publisherId: src.publisher_id, db });

          await db.query(
            `
              UPDATE offer_sources
              SET
                etag = COALESCE($2::text, etag),
                last_modified = COALESCE($3::text, last_modified),
                last_checked_at = $4::timestamptz,
                last_ingested_at = $4::timestamptz,
                last_ingested_count = $5::int,
                last_error = NULL,
                updated_at = now()
              WHERE id = $1::uuid
            `,
            [id, etag, lastModified, now.toISOString(), offers.length],
          );

          return reply.send({ id, status: "ingested", offers: offers.length });
        } catch (err) {
          await db.query(
            `
              UPDATE offer_sources
              SET
                last_checked_at = $2::timestamptz,
                last_error = $3::text,
                updated_at = now()
              WHERE id = $1::uuid
            `,
            [id, now.toISOString(), String(err)],
          );
          return reply.status(502).send({ error: "ingest_failed", message: String(err) });
        } finally {
          clearTimeout(timeout);
        }
      });

      // Audit trail (decision → ads → events) by adsRequestId
      admin.get("/audit/ads-request/:adsRequestId", async (req, reply) => {
        const params = req.params as { adsRequestId?: string };
        const adsRequestId = params.adsRequestId;
        if (!adsRequestId) return reply.status(400).send({ error: "invalid_request" });

        const toStringArray = (value: unknown): string[] => {
          if (!Array.isArray(value)) return [];
          return value.filter((v): v is string => typeof v === "string");
        };

        const decisionRes = await db.query(
          `
            SELECT
              id::text AS id,
              request_id,
              ads_request_id,
              publisher_id,
              tier,
              country,
              surface,
              query,
              ad_unit_id,
              returned_ads,
              no_fill_reason,
              decision_reason_codes,
              query_policy_allowed,
              query_policy_reason_codes,
              created_at
            FROM ad_decisions
            WHERE ads_request_id = $1
            ORDER BY created_at DESC
            LIMIT 1
          `,
          [adsRequestId],
        );
        const decision = decisionRes.rows[0] ?? null;

        const servedAdsRes = await db.query(
          `
            SELECT
              id::text AS id,
              ads_request_id,
              publisher_id,
              request_id,
              ad_unit_id,
              ad_instance_id,
              advertiser_id,
              campaign_id::text AS campaign_id,
              creative_id,
              reasons,
              created_at
            FROM ad_decision_ads
            WHERE ads_request_id = $1
            ORDER BY created_at ASC
          `,
          [adsRequestId],
        );

        const impressionsRes = await db.query(
          `
            SELECT
              impression_id,
              event_time,
              timestamp_ms,
              viewability_ms,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id::text AS campaign_id,
              creative_id,
              created_at
            FROM ad_impressions
            WHERE ads_request_id = $1
            ORDER BY event_time ASC
          `,
          [adsRequestId],
        );

        const clicksRes = await db.query(
          `
            SELECT
              click_id,
              token_id,
              impression_id,
              event_time,
              timestamp_ms,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id::text AS campaign_id,
              creative_id,
              created_at
            FROM ad_clicks
            WHERE ads_request_id = $1
            ORDER BY event_time ASC
          `,
          [adsRequestId],
        );

        const conversionsRes = await db.query(
          `
            SELECT
              conversion_id,
              click_id,
              event_time,
              timestamp_ms,
              value,
              currency,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id::text AS campaign_id,
              creative_id,
              metadata,
              created_at
            FROM ad_conversions
            WHERE ads_request_id = $1
            ORDER BY event_time ASC
          `,
          [adsRequestId],
        );

        return reply.send({
          adsRequestId,
          decision: decision
            ? {
                id: decision.id,
                requestId: decision.request_id,
                publisherId: decision.publisher_id,
                tier: decision.tier,
                country: decision.country,
                surface: decision.surface,
                query: decision.query,
                adUnitId: decision.ad_unit_id,
                returnedAds: decision.returned_ads,
                noFillReason: (decision.no_fill_reason as string | null) ?? null,
                decisionReasonCodes: toStringArray(decision.decision_reason_codes as unknown),
                queryPolicy:
                  decision.query_policy_allowed === null || decision.query_policy_allowed === undefined
                    ? null
                    : {
                        allowed: Boolean(decision.query_policy_allowed),
                        reasonCodes: toStringArray(decision.query_policy_reason_codes as unknown),
                      },
                createdAt: (decision.created_at as Date).toISOString(),
              }
            : null,
          servedAds: servedAdsRes.rows.map((r) => ({
            id: r.id as string,
            publisherId: (r.publisher_id as string | null) ?? null,
            requestId: (r.request_id as string | null) ?? null,
            adUnitId: (r.ad_unit_id as string | null) ?? null,
            adInstanceId: (r.ad_instance_id as string | null) ?? null,
            advertiserId: (r.advertiser_id as string | null) ?? null,
            campaignId: (r.campaign_id as string | null) ?? null,
            creativeId: (r.creative_id as string | null) ?? null,
            reasons: (r.reasons as unknown) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
          })),
          impressions: impressionsRes.rows.map((r) => ({
            impressionId: r.impression_id as string,
            eventTime: (r.event_time as Date).toISOString(),
            timestampMs: Number(r.timestamp_ms),
            viewabilityMs: (r.viewability_ms as number | null) ?? null,
            adUnitId: (r.ad_unit_id as string | null) ?? null,
            adsRequestId: (r.ads_request_id as string | null) ?? null,
            adInstanceId: (r.ad_instance_id as string | null) ?? null,
            publisherId: (r.publisher_id as string | null) ?? null,
            advertiserId: (r.advertiser_id as string | null) ?? null,
            campaignId: (r.campaign_id as string | null) ?? null,
            creativeId: (r.creative_id as string | null) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
          })),
          clicks: clicksRes.rows.map((r) => ({
            clickId: r.click_id as string,
            tokenId: (r.token_id as string | null) ?? null,
            impressionId: (r.impression_id as string | null) ?? null,
            eventTime: (r.event_time as Date).toISOString(),
            timestampMs: Number(r.timestamp_ms),
            adUnitId: (r.ad_unit_id as string | null) ?? null,
            adsRequestId: (r.ads_request_id as string | null) ?? null,
            adInstanceId: (r.ad_instance_id as string | null) ?? null,
            publisherId: (r.publisher_id as string | null) ?? null,
            advertiserId: (r.advertiser_id as string | null) ?? null,
            campaignId: (r.campaign_id as string | null) ?? null,
            creativeId: (r.creative_id as string | null) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
          })),
          conversions: conversionsRes.rows.map((r) => ({
            conversionId: r.conversion_id as string,
            clickId: (r.click_id as string | null) ?? null,
            eventTime: (r.event_time as Date).toISOString(),
            timestampMs: Number(r.timestamp_ms),
            value: (r.value as number | null) ?? null,
            currency: (r.currency as string | null) ?? null,
            adUnitId: (r.ad_unit_id as string | null) ?? null,
            adsRequestId: (r.ads_request_id as string | null) ?? null,
            adInstanceId: (r.ad_instance_id as string | null) ?? null,
            publisherId: (r.publisher_id as string | null) ?? null,
            advertiserId: (r.advertiser_id as string | null) ?? null,
            campaignId: (r.campaign_id as string | null) ?? null,
            creativeId: (r.creative_id as string | null) ?? null,
            metadata: (r.metadata as unknown) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
          })),
        });
      });

      // Audit trail (decision → ads → events) by requestId (works for no-fill decisions too)
      admin.get("/audit/request/:requestId", async (req, reply) => {
        const params = req.params as { requestId?: string };
        const requestId = params.requestId;
        if (!requestId) return reply.status(400).send({ error: "invalid_request" });

        const toStringArray = (value: unknown): string[] => {
          if (!Array.isArray(value)) return [];
          return value.filter((v): v is string => typeof v === "string");
        };

        const decisionRes = await db.query(
          `
            SELECT
              id::text AS id,
              request_id,
              ads_request_id,
              publisher_id,
              tier,
              country,
              surface,
              query,
              ad_unit_id,
              returned_ads,
              no_fill_reason,
              decision_reason_codes,
              query_policy_allowed,
              query_policy_reason_codes,
              created_at
            FROM ad_decisions
            WHERE request_id = $1
            ORDER BY created_at DESC
            LIMIT 1
          `,
          [requestId],
        );
        const decision = decisionRes.rows[0] ?? null;
        const adsRequestId = (decision?.ads_request_id as string | null) ?? null;

        if (!adsRequestId) {
          return reply.send({
            requestId,
            adsRequestId: null,
            decision: decision
              ? {
                  id: decision.id,
                  requestId: decision.request_id,
                  publisherId: decision.publisher_id,
                  tier: decision.tier,
                  country: decision.country,
                  surface: decision.surface,
                  query: decision.query,
                  adUnitId: decision.ad_unit_id,
                  returnedAds: decision.returned_ads,
                  noFillReason: (decision.no_fill_reason as string | null) ?? null,
                  decisionReasonCodes: toStringArray(decision.decision_reason_codes as unknown),
                  queryPolicy:
                    decision.query_policy_allowed === null || decision.query_policy_allowed === undefined
                      ? null
                      : {
                          allowed: Boolean(decision.query_policy_allowed),
                          reasonCodes: toStringArray(decision.query_policy_reason_codes as unknown),
                        },
                  createdAt: (decision.created_at as Date).toISOString(),
                }
              : null,
            servedAds: [],
            impressions: [],
            clicks: [],
            conversions: [],
          });
        }

        const servedAdsRes = await db.query(
          `
            SELECT
              id::text AS id,
              ads_request_id,
              publisher_id,
              request_id,
              ad_unit_id,
              ad_instance_id,
              advertiser_id,
              campaign_id::text AS campaign_id,
              creative_id,
              reasons,
              created_at
            FROM ad_decision_ads
            WHERE ads_request_id = $1
            ORDER BY created_at ASC
          `,
          [adsRequestId],
        );

        const impressionsRes = await db.query(
          `
            SELECT
              impression_id,
              event_time,
              timestamp_ms,
              viewability_ms,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id::text AS campaign_id,
              creative_id,
              created_at
            FROM ad_impressions
            WHERE ads_request_id = $1
            ORDER BY event_time ASC
          `,
          [adsRequestId],
        );

        const clicksRes = await db.query(
          `
            SELECT
              click_id,
              token_id,
              impression_id,
              event_time,
              timestamp_ms,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id::text AS campaign_id,
              creative_id,
              created_at
            FROM ad_clicks
            WHERE ads_request_id = $1
            ORDER BY event_time ASC
          `,
          [adsRequestId],
        );

        const conversionsRes = await db.query(
          `
            SELECT
              conversion_id,
              click_id,
              event_time,
              timestamp_ms,
              value,
              currency,
              ad_unit_id,
              ads_request_id,
              ad_instance_id,
              publisher_id,
              advertiser_id,
              campaign_id::text AS campaign_id,
              creative_id,
              metadata,
              created_at
            FROM ad_conversions
            WHERE ads_request_id = $1
            ORDER BY event_time ASC
          `,
          [adsRequestId],
        );

        return reply.send({
          requestId,
          adsRequestId,
          decision: decision
            ? {
                id: decision.id,
                requestId: decision.request_id,
                publisherId: decision.publisher_id,
                tier: decision.tier,
                country: decision.country,
                surface: decision.surface,
                query: decision.query,
                adUnitId: decision.ad_unit_id,
                returnedAds: decision.returned_ads,
                noFillReason: (decision.no_fill_reason as string | null) ?? null,
                decisionReasonCodes: toStringArray(decision.decision_reason_codes as unknown),
                queryPolicy:
                  decision.query_policy_allowed === null || decision.query_policy_allowed === undefined
                    ? null
                    : {
                        allowed: Boolean(decision.query_policy_allowed),
                        reasonCodes: toStringArray(decision.query_policy_reason_codes as unknown),
                      },
                createdAt: (decision.created_at as Date).toISOString(),
              }
            : null,
          servedAds: servedAdsRes.rows.map((r) => ({
            id: r.id as string,
            publisherId: (r.publisher_id as string | null) ?? null,
            requestId: (r.request_id as string | null) ?? null,
            adUnitId: (r.ad_unit_id as string | null) ?? null,
            adInstanceId: (r.ad_instance_id as string | null) ?? null,
            advertiserId: (r.advertiser_id as string | null) ?? null,
            campaignId: (r.campaign_id as string | null) ?? null,
            creativeId: (r.creative_id as string | null) ?? null,
            reasons: (r.reasons as unknown) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
          })),
          impressions: impressionsRes.rows.map((r) => ({
            impressionId: r.impression_id as string,
            eventTime: (r.event_time as Date).toISOString(),
            timestampMs: Number(r.timestamp_ms),
            viewabilityMs: (r.viewability_ms as number | null) ?? null,
            adUnitId: (r.ad_unit_id as string | null) ?? null,
            adsRequestId: (r.ads_request_id as string | null) ?? null,
            adInstanceId: (r.ad_instance_id as string | null) ?? null,
            publisherId: (r.publisher_id as string | null) ?? null,
            advertiserId: (r.advertiser_id as string | null) ?? null,
            campaignId: (r.campaign_id as string | null) ?? null,
            creativeId: (r.creative_id as string | null) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
          })),
          clicks: clicksRes.rows.map((r) => ({
            clickId: r.click_id as string,
            tokenId: (r.token_id as string | null) ?? null,
            impressionId: (r.impression_id as string | null) ?? null,
            eventTime: (r.event_time as Date).toISOString(),
            timestampMs: Number(r.timestamp_ms),
            adUnitId: (r.ad_unit_id as string | null) ?? null,
            adsRequestId: (r.ads_request_id as string | null) ?? null,
            adInstanceId: (r.ad_instance_id as string | null) ?? null,
            publisherId: (r.publisher_id as string | null) ?? null,
            advertiserId: (r.advertiser_id as string | null) ?? null,
            campaignId: (r.campaign_id as string | null) ?? null,
            creativeId: (r.creative_id as string | null) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
          })),
          conversions: conversionsRes.rows.map((r) => ({
            conversionId: r.conversion_id as string,
            clickId: (r.click_id as string | null) ?? null,
            eventTime: (r.event_time as Date).toISOString(),
            timestampMs: Number(r.timestamp_ms),
            value: (r.value as number | null) ?? null,
            currency: (r.currency as string | null) ?? null,
            adUnitId: (r.ad_unit_id as string | null) ?? null,
            adsRequestId: (r.ads_request_id as string | null) ?? null,
            adInstanceId: (r.ad_instance_id as string | null) ?? null,
            publisherId: (r.publisher_id as string | null) ?? null,
            advertiserId: (r.advertiser_id as string | null) ?? null,
            campaignId: (r.campaign_id as string | null) ?? null,
            creativeId: (r.creative_id as string | null) ?? null,
            metadata: (r.metadata as unknown) ?? null,
            createdAt: (r.created_at as Date).toISOString(),
          })),
        });
      });
    },
    { prefix: "/v1/admin" },
  );
}
