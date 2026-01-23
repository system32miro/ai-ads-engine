import type { DbPool } from "./db.js";

export type InventoryCreative = {
  advertiserId: string;
  advertiserName: string;
  advertiserUrl: string | null;
  advertiserFaviconUrl: string | null;
  campaignId: string;
  campaignSource: "direct" | "network";
  campaignPriority: number;
  dailyBudgetMicros: bigint | null;
  totalBudgetMicros: bigint | null;
  creativeId: string;
  companyName: string | null;
  title: string;
  body: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
  targetUrl: string;
  keywords: string[];
};

export type SearchInventoryInput = {
  publisherId: string;
  query: string;
  country?: string;
  maxAds: number;
};

function buildWebSearchQuery(input: string): string {
  const rawTokens = input.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const stopwords = new Set([
    "a",
    "o",
    "os",
    "as",
    "um",
    "uma",
    "de",
    "do",
    "da",
    "dos",
    "das",
    "para",
    "por",
    "com",
    "sem",
    "e",
    "ou",
    "the",
    "and",
    "or",
    "for",
    "vs",
    "best",
    "melhor",
    "buy",
    "comprar",
    "price",
    "preço",
    "review",
    "comparar",
    "onde",
    "recomend",
  ]);

  const tokens: string[] = [];
  for (const t of rawTokens) {
    if (t.length < 2) continue;
    if (stopwords.has(t)) continue;
    if (!tokens.includes(t)) tokens.push(t);
    if (tokens.length >= 8) break;
  }

  // OR-query to avoid "all terms must match" pitfalls for generic modifiers like "best".
  return tokens.length ? tokens.join(" OR ") : input;
}

export async function searchInventory(db: DbPool, input: SearchInventoryInput): Promise<InventoryCreative[]> {
  const client = await db.connect();
  try {
    const nowIso = new Date().toISOString();
    const q = buildWebSearchQuery(input.query);
    const res = await client.query<{
      advertiser_id: string;
      advertiser_name: string;
      advertiser_url: string | null;
      advertiser_favicon_url: string | null;
      campaign_id: string;
      campaign_source: "direct" | "network";
      campaign_priority: number;
      daily_budget_micros: string | null;
      total_budget_micros: string | null;
      creative_id: string;
      company_name: string | null;
      title: string;
      body: string | null;
      image_url: string | null;
      favicon_url: string | null;
      target_url: string;
      keywords: string[];
    }>(
      `
        WITH q AS (
          SELECT websearch_to_tsquery('simple', $1) AS tsq
        )
        SELECT
          a.id AS advertiser_id,
          a.name AS advertiser_name,
          a.url AS advertiser_url,
          a.favicon_url AS advertiser_favicon_url,
          c.id::text AS campaign_id,
          c.source AS campaign_source,
          c.priority AS campaign_priority,
          c.daily_budget_micros::text AS daily_budget_micros,
          c.total_budget_micros::text AS total_budget_micros,
          cr.id AS creative_id,
          cr.company_name AS company_name,
          cr.title AS title,
          cr.body AS body,
          cr.image_url AS image_url,
          cr.favicon_url AS favicon_url,
          cr.target_url AS target_url,
          cr.keywords AS keywords
        FROM creatives cr
        JOIN campaigns c ON c.id = cr.campaign_id
        JOIN advertisers a ON a.id = cr.advertiser_id
        JOIN q ON true
        WHERE
          cr.status = 'active'
          AND c.status = 'active'
          AND (
            (c.source = 'direct' AND c.publisher_id = $5::text)
            OR (c.source = 'network' AND c.publisher_id IS NULL)
          )
          AND (c.start_at IS NULL OR c.start_at <= $2::timestamptz)
          AND (c.end_at IS NULL OR c.end_at >= $2::timestamptz)
          AND (
            c.allowed_countries IS NULL
            OR $3::text IS NULL
            OR $3 = ANY (c.allowed_countries)
          )
          AND cr.search_tsv @@ q.tsq
        ORDER BY
          CASE WHEN c.source = 'direct' THEN 0 ELSE 1 END ASC,
          c.priority ASC,
          ts_rank(cr.search_tsv, q.tsq) DESC
        LIMIT $4::int
      `,
      [q, nowIso, input.country ?? null, input.maxAds, input.publisherId],
    );

    return res.rows.map((r) => ({
      advertiserId: r.advertiser_id,
      advertiserName: r.advertiser_name,
      advertiserUrl: r.advertiser_url,
      advertiserFaviconUrl: r.advertiser_favicon_url,
      campaignId: r.campaign_id,
      campaignSource: r.campaign_source,
      campaignPriority: r.campaign_priority,
      dailyBudgetMicros: r.daily_budget_micros ? BigInt(r.daily_budget_micros) : null,
      totalBudgetMicros: r.total_budget_micros ? BigInt(r.total_budget_micros) : null,
      creativeId: r.creative_id,
      companyName: r.company_name,
      title: r.title,
      body: r.body,
      imageUrl: r.image_url,
      faviconUrl: r.favicon_url,
      targetUrl: r.target_url,
      keywords: r.keywords ?? [],
    }));
  } finally {
    client.release();
  }
}
