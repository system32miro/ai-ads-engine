import type { DbPool } from "./db.js";
import crypto from "node:crypto";
import type { PoolClient } from "pg";

function hashApiKey(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("base64url");
}

type SeedAdvertiser = {
  id: string;
  name: string;
  url: string;
  faviconUrl?: string;
};

type SeedCreative = {
  id: string;
  advertiserId: string;
  companyName: string;
  title: string;
  body?: string;
  imageUrl?: string;
  faviconUrl?: string;
  targetUrl: string;
  keywords: string[];
};

const SEED_ADVERTISERS: SeedAdvertiser[] = [
  {
    id: "acme",
    name: "Acme Laptops",
    url: "https://example.com",
    faviconUrl: "https://www.google.com/s2/favicons?sz=128&domain_url=example.com",
  },
  {
    id: "cloudnine",
    name: "CloudNine",
    url: "https://example.org",
    faviconUrl: "https://www.google.com/s2/favicons?sz=128&domain_url=example.org",
  },
  {
    id: "learnfast",
    name: "LearnFast",
    url: "https://example.net",
    faviconUrl: "https://www.google.com/s2/favicons?sz=128&domain_url=example.net",
  },
];

// Global network inventory (publisher_id NULL) used as fallback for new publishers.
// Use unique IDs to avoid collisions with direct advertisers created per tenant.
const NETWORK_ADVERTISER: SeedAdvertiser = {
  id: "network_demo",
  name: "Network Demo",
  url: "https://example.com",
  faviconUrl: "https://www.google.com/s2/favicons?sz=128&domain_url=example.com",
};

const NETWORK_CREATIVE: SeedCreative = {
  id: "network_demo_laptop_1",
  advertiserId: "network_demo",
  companyName: "Network Demo",
  title: "Network Laptop — built for coding",
  body: "Oferta global (network) para preencher inventário quando o publisher não tem campanhas direct.",
  imageUrl: "https://picsum.photos/seed/network-demo/256/256",
  faviconUrl: "https://www.google.com/s2/favicons?sz=128&domain_url=example.com",
  targetUrl: "https://example.com/network-demo",
  keywords: ["laptop", "notebook", "coding", "developer", "dev"],
};

async function ensureNetworkInventory(client: PoolClient): Promise<void> {
  await client.query(
    `
      INSERT INTO advertisers (id, name, url, favicon_url, publisher_id)
      VALUES ($1, $2, $3, $4, NULL)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        url = EXCLUDED.url,
        favicon_url = EXCLUDED.favicon_url,
        publisher_id = NULL,
        updated_at = now()
    `,
    [NETWORK_ADVERTISER.id, NETWORK_ADVERTISER.name, NETWORK_ADVERTISER.url, NETWORK_ADVERTISER.faviconUrl ?? null],
  );

  const existingCampaign = await client.query<{ id: string }>(
    `
      SELECT id::text AS id
      FROM campaigns
      WHERE advertiser_id = $1 AND source = 'network'
      ORDER BY created_at DESC
      LIMIT 1
    `,
    [NETWORK_ADVERTISER.id],
  );
  let networkCampaignId = existingCampaign.rows[0]?.id ?? null;

  if (!networkCampaignId) {
    const networkCampaignRes = await client.query<{ id: string }>(
      `
        INSERT INTO campaigns (advertiser_id, publisher_id, name, source, status, priority)
        VALUES ($1, NULL, $2, 'network', 'active', 50)
        RETURNING id::text
      `,
      [NETWORK_ADVERTISER.id, `${NETWORK_ADVERTISER.name} — Network`],
    );
    networkCampaignId = networkCampaignRes.rows[0]?.id ?? null;
  }
  if (!networkCampaignId) return;

  await client.query(
    `
      INSERT INTO creatives (
        id, campaign_id, advertiser_id, publisher_id, status,
        company_name, title, body, image_url, favicon_url, target_url, keywords
      )
      VALUES ($1, $2::uuid, $3, NULL, 'active', $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (id) DO UPDATE SET
        campaign_id = EXCLUDED.campaign_id,
        advertiser_id = EXCLUDED.advertiser_id,
        publisher_id = NULL,
        status = EXCLUDED.status,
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
      NETWORK_CREATIVE.id,
      networkCampaignId,
      NETWORK_CREATIVE.advertiserId,
      NETWORK_CREATIVE.companyName,
      NETWORK_CREATIVE.title,
      NETWORK_CREATIVE.body ?? null,
      NETWORK_CREATIVE.imageUrl ?? null,
      NETWORK_CREATIVE.faviconUrl ?? null,
      NETWORK_CREATIVE.targetUrl,
      NETWORK_CREATIVE.keywords,
    ],
  );
}

const SEED_CREATIVES: SeedCreative[] = [
  {
    id: "acme_laptop_1",
    advertiserId: "acme",
    companyName: "Acme Laptops",
    title: "Acme DevBook — Laptop para programadores",
    body: "Leve, rápido e com bateria para o dia todo. Ideal para coding.",
    imageUrl: "https://picsum.photos/seed/devbook/256/256",
    faviconUrl: "https://www.google.com/s2/favicons?sz=128&domain_url=example.com",
    targetUrl: "https://example.com/devbook",
    keywords: ["laptop", "notebook", "coding", "programação", "developer", "dev"],
  },
  {
    id: "cloudnine_hosting_1",
    advertiserId: "cloudnine",
    companyName: "CloudNine",
    title: "Deploy em minutos — hosting para apps",
    body: "CI/CD, preview deployments e observabilidade integrada.",
    imageUrl: "https://picsum.photos/seed/cloudnine/256/256",
    faviconUrl: "https://www.google.com/s2/favicons?sz=128&domain_url=example.org",
    targetUrl: "https://example.org/deploy",
    keywords: ["deploy", "hosting", "server", "api", "devops", "ci", "cd"],
  },
  {
    id: "learnfast_courses_1",
    advertiserId: "learnfast",
    companyName: "LearnFast",
    title: "Aprende TypeScript na prática",
    body: "Curso completo com projetos reais e revisão de código.",
    imageUrl: "https://picsum.photos/seed/learnfast/256/256",
    faviconUrl: "https://www.google.com/s2/favicons?sz=128&domain_url=example.net",
    targetUrl: "https://example.net/typescript",
    keywords: ["typescript", "curso", "learn", "programação", "frontend", "backend"],
  },
];

export async function seedIfEmpty(db: DbPool): Promise<void> {
  const client = await db.connect();
  try {
    // Ensure the demo publisher exists for local/dev.
    await client.query(
      `
        INSERT INTO publishers (id, name)
        VALUES ('demo', 'Demo Publisher')
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          updated_at = now()
      `,
    );

    const demoPublisherKey = process.env["DEMO_PUBLISHER_API_KEY"];
    if (demoPublisherKey && demoPublisherKey.trim().length) {
      const keyHash = hashApiKey(demoPublisherKey.trim());
      await client.query(
        `
          INSERT INTO publisher_api_keys (publisher_id, name, key_hash, scopes)
          VALUES ('demo', 'demo', $1, ARRAY['ads:decide'])
          ON CONFLICT (key_hash) DO UPDATE SET
            publisher_id = EXCLUDED.publisher_id,
            name = EXCLUDED.name,
            scopes = EXCLUDED.scopes,
            revoked_at = NULL
        `,
        [keyHash],
      );
    }

    // Always ensure there is at least one global network campaign so new publishers are not "empty".
    await client.query("BEGIN");
    try {
      await ensureNetworkInventory(client);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }

    const creativesCount = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM creatives",
    );
    const count = Number(creativesCount.rows[0]?.count ?? "0");
    if (count > 0) return;

    await client.query("BEGIN");
    try {
      for (const adv of SEED_ADVERTISERS) {
        await client.query(
          `
            INSERT INTO advertisers (id, name, url, favicon_url, publisher_id)
            VALUES ($1, $2, $3, $4, 'demo')
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              url = EXCLUDED.url,
              favicon_url = EXCLUDED.favicon_url,
              publisher_id = EXCLUDED.publisher_id,
              updated_at = now()
          `,
          [adv.id, adv.name, adv.url, adv.faviconUrl ?? null],
        );
      }

      const campaignIdsByAdvertiser = new Map<string, string>();
      for (const adv of SEED_ADVERTISERS) {
        const res = await client.query<{ id: string }>(
          `
            INSERT INTO campaigns (advertiser_id, publisher_id, name, source, status, priority)
            VALUES ($1, 'demo', $2, 'direct', 'active', 10)
            RETURNING id::text
          `,
          [adv.id, `${adv.name} — Default`],
        );
        const id = res.rows[0]?.id;
        if (id) campaignIdsByAdvertiser.set(adv.id, id);
      }

      for (const creative of SEED_CREATIVES) {
        const campaignId = campaignIdsByAdvertiser.get(creative.advertiserId);
        if (!campaignId) continue;
        await client.query(
          `
            INSERT INTO creatives (
              id, campaign_id, advertiser_id, publisher_id, status,
              company_name, title, body, image_url, favicon_url, target_url, keywords
            )
            VALUES ($1, $2::uuid, $3, 'demo', 'active', $4, $5, $6, $7, $8, $9, $10)
            ON CONFLICT (id) DO UPDATE SET
              campaign_id = EXCLUDED.campaign_id,
              advertiser_id = EXCLUDED.advertiser_id,
              publisher_id = EXCLUDED.publisher_id,
              status = EXCLUDED.status,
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
            creative.id,
            campaignId,
            creative.advertiserId,
            creative.companyName,
            creative.title,
            creative.body ?? null,
            creative.imageUrl ?? null,
            creative.faviconUrl ?? null,
            creative.targetUrl,
            creative.keywords,
          ],
        );
      }

      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  } finally {
    client.release();
  }
}
