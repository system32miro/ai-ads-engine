import type { FastifyInstance } from "fastify";
import type { AdsApiConfig } from "./config.js";
import type { DbPool } from "./db.js";

export type AdminDeps = {
  config: AdsApiConfig;
  db: DbPool;
};

function getAdminKeyFromRequest(req: { headers: Record<string, unknown> }): string | null {
  const auth = req.headers["authorization"];
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice("bearer ".length).trim();
  }
  const headerKey = req.headers["x-admin-api-key"];
  if (typeof headerKey === "string") return headerKey.trim();
  return null;
}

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

export function registerAdminRoutes(app: FastifyInstance, deps: AdminDeps) {
  const { config, db } = deps;

  void app.register(
    async (admin) => {
      admin.addHook("onRequest", async (req, reply) => {
        const key = getAdminKeyFromRequest(req);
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

          const res = await db.query(
            `
              INSERT INTO advertisers (id, name, url, favicon_url)
              VALUES ($1, $2, $3, $4)
              ON CONFLICT (id) DO NOTHING
              RETURNING id
            `,
            [id, name, url, faviconUrl],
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

          const res = await db.query(
            `
              UPDATE advertisers
              SET name = $2, url = $3, favicon_url = $4, updated_at = now()
              WHERE id = $1
              RETURNING id
            `,
            [id, name, url, faviconUrl],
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

          const res = await db.query<{ id: string }>(
            `
              INSERT INTO campaigns (
                advertiser_id, name, source, status, priority, start_at, end_at, allowed_countries,
                daily_budget_micros, total_budget_micros
              )
              VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8::text[], $9::bigint, $10::bigint)
              RETURNING id::text
            `,
            [
              advertiserId,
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

          const res = await db.query(
            `
              UPDATE campaigns
              SET
                advertiser_id = $2,
                name = $3,
                source = $4,
                status = $5,
                priority = $6,
                start_at = $7::timestamptz,
                end_at = $8::timestamptz,
                allowed_countries = $9::text[],
                daily_budget_micros = $10::bigint,
                total_budget_micros = $11::bigint,
                updated_at = now()
              WHERE id = $1::uuid
              RETURNING id
            `,
            [
              id,
              advertiserId,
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

          const res = await db.query(
            `
              INSERT INTO creatives (
                id, campaign_id, advertiser_id, status,
                company_name, title, body, image_url, favicon_url, target_url, keywords
              )
              VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11::text[])
              ON CONFLICT (id) DO NOTHING
              RETURNING id
            `,
            [
              id,
              campaignId,
              advertiserId,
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

          const res = await db.query(
            `
              UPDATE creatives
              SET
                campaign_id = $2::uuid,
                advertiser_id = $3,
                status = $4,
                company_name = $5,
                title = $6,
                body = $7,
                image_url = $8,
                favicon_url = $9,
                target_url = $10,
                keywords = $11::text[],
                updated_at = now()
              WHERE id = $1
              RETURNING id
            `,
            [
              id,
              campaignId,
              advertiserId,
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
    },
    { prefix: "/v1/admin" },
  );
}
