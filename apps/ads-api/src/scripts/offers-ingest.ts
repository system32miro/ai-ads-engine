import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig } from "../config.js";
import { createDbPool } from "../db.js";
import type { DbPool } from "../db.js";
import { runMigrations } from "../migrate.js";

type CsvRow = Record<string, string>;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function parseArgs(argv: string[]): { file?: string; url?: string; sourceId: string; publisherId?: string } {
  const out: { file?: string; url?: string; sourceId: string; publisherId?: string } = { sourceId: "offers" };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--file") {
      const v = argv[i + 1];
      if (v) out.file = v;
    }
    if (a === "--url") {
      const v = argv[i + 1];
      if (v) out.url = v;
    }
    if (a === "--source-id") {
      const v = argv[i + 1];
      if (v) out.sourceId = v;
    }
    if (a === "--publisher-id") {
      const v = argv[i + 1];
      if (v) out.publisherId = v;
    }
  }
  return out;
}

export function uuidV5FromString(input: string): string {
  const bytes = crypto.createHash("sha1").update(input).digest(); // 20 bytes
  // Use first 16 bytes as UUID and set version/variant.
  const b = Buffer.from(bytes.subarray(0, 16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x50; // version 5
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80; // variant RFC4122
  const hex = b.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function normalizeTokens(input: unknown): string[] {
  if (Array.isArray(input)) return input.filter((v): v is string => typeof v === "string").map((s) => s.trim()).filter(Boolean);
  if (typeof input === "string") {
    return input
      .split(/[|,]/g)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [];
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function requireString(value: unknown, field: string): string {
  if (!isNonEmptyString(value)) throw new Error(`invalid_offer:${field}`);
  return value.trim();
}

function optionalString(value: unknown): string | undefined {
  if (!isNonEmptyString(value)) return undefined;
  return value.trim();
}

function requireUrl(value: unknown, field: string): string {
  const s = requireString(value, field);
  try {
    // eslint-disable-next-line no-new
    new URL(s);
  } catch {
    throw new Error(`invalid_offer:${field}_url`);
  }
  return s;
}

export function parseCsv(text: string): CsvRow[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
        continue;
      }
      if (ch === '"') {
        inQuotes = false;
        continue;
      }
      cell += ch;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }

    if (ch === "\n") {
      row.push(cell);
      cell = "";
      if (row.length > 1 || row.some((c) => c.trim().length)) rows.push(row);
      row = [];
      continue;
    }

    if (ch === "\r") continue;
    cell += ch;
  }

  row.push(cell);
  if (row.length > 1 || row.some((c) => c.trim().length)) rows.push(row);

  if (rows.length === 0) return [];
  const header = rows[0]!.map((h) => h.trim());
  const out: CsvRow[] = [];
  for (const r of rows.slice(1)) {
    const obj: CsvRow = {};
    for (let i = 0; i < header.length; i += 1) {
      const key = header[i];
      if (!key) continue;
      obj[key] = (r[i] ?? "").trim();
    }
    out.push(obj);
  }
  return out;
}

type Offer = {
  offerId: string;
  advertiserId: string;
  advertiserName: string;
  advertiserUrl?: string;
  title: string;
  body?: string;
  targetUrl: string;
  imageUrl?: string;
  keywords: string[];
};

export function parseOfferFromUnknown(input: unknown): Offer {
  const o = (input ?? {}) as Record<string, unknown>;
  const offerId = requireString(o["offerId"] ?? o["offer_id"] ?? o["id"], "offerId");
  const advertiserId = requireString(
    o["advertiserId"] ?? o["advertiser_id"] ?? o["merchantId"] ?? o["merchant_id"],
    "advertiserId",
  );
  const advertiserName = requireString(
    o["advertiserName"] ?? o["advertiser_name"] ?? o["merchantName"] ?? o["merchant_name"],
    "advertiserName",
  );
  const advertiserUrl = optionalString(o["advertiserUrl"] ?? o["advertiser_url"] ?? o["merchantUrl"] ?? o["merchant_url"]);
  if (advertiserUrl) requireUrl(advertiserUrl, "advertiserUrl");

  const title = requireString(o["title"], "title");
  const body = optionalString(o["body"]);
  const targetUrl = requireUrl(o["targetUrl"] ?? o["target_url"] ?? o["url"], "targetUrl");
  const imageUrl = optionalString(o["imageUrl"] ?? o["image_url"]);
  if (imageUrl) requireUrl(imageUrl, "imageUrl");

  return {
    offerId,
    advertiserId,
    advertiserName,
    advertiserUrl,
    title,
    body,
    targetUrl,
    imageUrl,
    keywords: normalizeTokens(o["keywords"]),
  };
}

export function offersFromJson(text: string): Offer[] {
  const parsed = JSON.parse(text) as unknown;
  const list = Array.isArray(parsed) ? parsed : [];
  return list.map((o) => parseOfferFromUnknown(o));
}

export function offersFromCsv(text: string): Offer[] {
  const rows = parseCsv(text);
  return rows.map((r) =>
    parseOfferFromUnknown({
      offerId: r["offer_id"] || r["offerId"] || r["id"],
      advertiserId: r["advertiser_id"] || r["advertiserId"] || r["merchant_id"] || r["merchantId"],
      advertiserName: r["advertiser_name"] || r["advertiserName"] || r["merchant_name"] || r["merchantName"],
      advertiserUrl: r["advertiser_url"] || r["advertiserUrl"] || r["merchant_url"] || r["merchantUrl"] || undefined,
      title: r["title"],
      body: r["body"] || undefined,
      targetUrl: r["target_url"] || r["targetUrl"] || r["url"],
      imageUrl: r["image_url"] || r["imageUrl"] || undefined,
      keywords: normalizeTokens(r["keywords"] || ""),
    }),
  );
}

export async function readSource(params: { file?: string; url?: string }): Promise<{ text: string; origin: string }> {
  if (params.file) {
    const resolved = await resolveInputFile(params.file);
    const text = await fs.readFile(resolved, "utf8");
    return { text, origin: resolved };
  }
  if (params.url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(params.url, { signal: controller.signal });
      if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
      const text = await res.text();
      return { text, origin: params.url };
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error("Provide --file <path> or --url <https://...>");
}

export async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function findWorkspaceRoot(startDir: string): Promise<string | null> {
  let dir = startDir;
  for (let i = 0; i < 10; i += 1) {
    const candidate = path.join(dir, "pnpm-workspace.yaml");
    if (await fileExists(candidate)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export async function resolveInputFile(file: string): Promise<string> {
  if (path.isAbsolute(file)) return file;

  const cwdResolved = path.resolve(process.cwd(), file);
  if (await fileExists(cwdResolved)) return cwdResolved;

  const root = await findWorkspaceRoot(process.cwd());
  if (root) {
    const rootResolved = path.resolve(root, file);
    if (await fileExists(rootResolved)) return rootResolved;
  }

  throw new Error(`File not found: ${file}`);
}

export function detectFormat(origin: string, text: string): "json" | "csv" {
  if (origin.toLowerCase().endsWith(".json")) return "json";
  if (origin.toLowerCase().endsWith(".csv")) return "csv";
  const head = text.trimStart().slice(0, 64);
  if (head.startsWith("{") || head.startsWith("[")) return "json";
  if (text.includes("\n") && text.includes(",")) return "csv";
  return "json";
}

function faviconFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return `https://www.google.com/s2/favicons?sz=128&domain_url=${encodeURIComponent(u.origin)}`;
  } catch {
    return null;
  }
}

export async function ingestOffers(params: {
  offers: Offer[];
  sourceId: string;
  publisherId?: string | null;
  databaseUrl?: string;
  db?: DbPool;
}) {
  const shouldCloseDb = !params.db;
  const db = params.db ?? createDbPool(params.databaseUrl ?? loadConfig().databaseUrl);
  if (!params.db) await runMigrations(db);
  const client = await db.connect();

  const offersByAdvertiser = new Map<string, Offer[]>();
  const allCreativeIds: string[] = [];
  for (const o of params.offers) {
    const list = offersByAdvertiser.get(o.advertiserId) ?? [];
    list.push(o);
    offersByAdvertiser.set(o.advertiserId, list);
  }

  const publisherId = params.publisherId ?? null;
  const scopePrefix = publisherId ? `offer_${publisherId}_${params.sourceId}_` : `offer_${params.sourceId}_`;
  const advertiserPrefix = publisherId ? `pub_${publisherId}_${params.sourceId}_` : `net_${params.sourceId}_`;
  const campaignSource: "direct" | "network" = publisherId ? "direct" : "network";
  const campaignPriority = publisherId ? 150 : 200;

  try {
    await client.query("BEGIN");

    for (const [advertiserId, offers] of offersByAdvertiser.entries()) {
      const advertiserName = offers[0]!.advertiserName;
      const advertiserUrl = offers.find((o) => o.advertiserUrl)?.advertiserUrl ?? undefined;
      const faviconUrl = faviconFromUrl(advertiserUrl);

      const internalAdvertiserId = `${advertiserPrefix}${advertiserId}`;

      await client.query(
        `
          INSERT INTO advertisers (id, name, url, favicon_url, publisher_id)
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name,
            url = COALESCE(EXCLUDED.url, advertisers.url),
            favicon_url = COALESCE(EXCLUDED.favicon_url, advertisers.favicon_url),
            publisher_id = EXCLUDED.publisher_id,
            updated_at = now()
        `,
        [internalAdvertiserId, advertiserName, advertiserUrl ?? null, faviconUrl, publisherId],
      );

      const campaignId = uuidV5FromString(`campaign:${publisherId ?? "network"}:${params.sourceId}:${internalAdvertiserId}`);
      const campaignName = `${advertiserName} — Offers (${params.sourceId})`;

      await client.query(
        `
          INSERT INTO campaigns (id, advertiser_id, publisher_id, name, source, status, priority)
          VALUES ($1::uuid, $2, $3, $4, $5, 'active', $6)
          ON CONFLICT (id) DO UPDATE SET
            advertiser_id = EXCLUDED.advertiser_id,
            publisher_id = EXCLUDED.publisher_id,
            name = EXCLUDED.name,
            source = EXCLUDED.source,
            status = EXCLUDED.status,
            priority = EXCLUDED.priority,
            updated_at = now()
        `,
        [campaignId, internalAdvertiserId, publisherId, campaignName, campaignSource, campaignPriority],
      );

      const activeCreativeIds: string[] = [];

      for (const o of offers) {
        const creativeId = `${scopePrefix}${o.offerId}`;
        activeCreativeIds.push(creativeId);
        allCreativeIds.push(creativeId);

        await client.query(
          `
            INSERT INTO creatives (
              id, campaign_id, advertiser_id, publisher_id, status,
              company_name, title, body, image_url, favicon_url, target_url, keywords
            )
            VALUES ($1, $2::uuid, $3, $4, 'active', $5, $6, $7, $8, $9, $10, $11)
            ON CONFLICT (id) DO UPDATE SET
              campaign_id = EXCLUDED.campaign_id,
              advertiser_id = EXCLUDED.advertiser_id,
              publisher_id = EXCLUDED.publisher_id,
              status = 'active',
              company_name = EXCLUDED.company_name,
              title = EXCLUDED.title,
              body = EXCLUDED.body,
              image_url = EXCLUDED.image_url,
              favicon_url = EXCLUDED.favicon_url,
              target_url = EXCLUDED.target_url,
              keywords = EXCLUDED.keywords,
              updated_at = now()
          `,
          [
            creativeId,
            campaignId,
            internalAdvertiserId,
            publisherId,
            advertiserName,
            o.title,
            o.body ?? null,
            o.imageUrl ?? null,
            faviconUrl,
            o.targetUrl,
            o.keywords,
          ],
        );
      }

      // Soft-delete missing offers for this (sourceId, advertiser) campaign.
      await client.query(
        `
          UPDATE creatives
          SET status = 'archived', updated_at = now()
          WHERE campaign_id = $1::uuid
            AND (publisher_id IS NOT DISTINCT FROM $4::text)
            AND id LIKE $2
            AND NOT (id = ANY($3::text[]))
        `,
        [campaignId, `${scopePrefix}%`, activeCreativeIds, publisherId],
      );
    }

    // Soft-delete offers removed from the feed entirely (including advertisers no longer present).
    await client.query(
      `
        UPDATE creatives
        SET status = 'archived', updated_at = now()
        WHERE (publisher_id IS NOT DISTINCT FROM $1::text)
          AND id LIKE $2
          AND NOT (id = ANY($3::text[]))
      `,
      [publisherId, `${scopePrefix}%`, allCreativeIds],
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    if (shouldCloseDb) await db.end();
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  const config = loadConfig();

  assert(!(args.file && args.url), "Provide only one of --file or --url");
  const sourceId = args.sourceId || "offers";
  const publisherId = args.publisherId ?? process.env["OFFERS_PUBLISHER_ID"] ?? null;
  const src = await readSource({
    file: args.file ?? process.env["OFFERS_SOURCE_FILE"],
    url: args.url ?? process.env["OFFERS_SOURCE_URL"],
  });
  const format = detectFormat(src.origin, src.text);

  const offers = format === "csv" ? offersFromCsv(src.text) : offersFromJson(src.text);
  assert(offers.length > 0, "No offers found in input");

  await ingestOffers({ offers, sourceId, publisherId, databaseUrl: config.databaseUrl });
  console.log(`[ads-api] offers ingested (${offers.length}) from ${src.origin}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
