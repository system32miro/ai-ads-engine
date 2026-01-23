import http from "node:http";
import crypto from "node:crypto";
import { loadConfig } from "../config.js";
import { createDbPool } from "../db.js";
import { runMigrations } from "../migrate.js";
import { readSource, detectFormat, offersFromCsv, offersFromJson, ingestOffers } from "./offers-ingest.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function withServer(
  handlers: Record<string, { contentType: string; body: string }>,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = http.createServer((req, res) => {
    const url = req.url ?? "/";
    const handler = handlers[url];
    if (!handler) {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    res.statusCode = 200;
    res.setHeader("content-type", handler.contentType);
    res.end(handler.body);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert(addr && typeof addr === "object" && typeof addr.port === "number", "failed to bind local server");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function assertCreativeExists(params: {
  databaseUrl: string;
  sourceId: string;
  offerId: string;
}): Promise<void> {
  const db = createDbPool(params.databaseUrl);
  try {
    const creativeId = `offer_${params.sourceId}_${params.offerId}`;
    const res = await db.query<{ id: string; status: string; publisher_id: string | null }>(
      `SELECT id, status, publisher_id FROM creatives WHERE id = $1 LIMIT 1`,
      [creativeId],
    );
    const row = res.rows[0];
    assert(row, `expected creative ${creativeId} to exist`);
    assert(row.status === "active", `expected creative ${creativeId} to be active`);
    assert(row.publisher_id === null, `expected creative ${creativeId} to be network (publisher_id NULL)`);
  } finally {
    await db.end();
  }
}

const config = loadConfig();

{
  const db = createDbPool(config.databaseUrl);
  await runMigrations(db);
  await db.end();
}

// 1) Local file JSON
{
  const sourceId = `smoke_json_${crypto.randomBytes(3).toString("hex")}`;
  const src = await readSource({ file: "offers/offers.json" });
  const format = detectFormat(src.origin, src.text);
  assert(format === "json", `expected json format, got ${format}`);
  const offers = offersFromJson(src.text);
  await ingestOffers({ offers, sourceId, databaseUrl: config.databaseUrl });
  await assertCreativeExists({ databaseUrl: config.databaseUrl, sourceId, offerId: offers[0]!.offerId });
}

// 2) Local file CSV
{
  const sourceId = `smoke_csv_${crypto.randomBytes(3).toString("hex")}`;
  const src = await readSource({ file: "offers/offers.csv" });
  const format = detectFormat(src.origin, src.text);
  assert(format === "csv", `expected csv format, got ${format}`);
  const offers = offersFromCsv(src.text);
  await ingestOffers({ offers, sourceId, databaseUrl: config.databaseUrl });
  await assertCreativeExists({ databaseUrl: config.databaseUrl, sourceId, offerId: offers[0]!.offerId });
}

// 3) URL JSON + URL CSV (served locally)
{
  const jsonText = await readSource({ file: "offers/offers.json" });
  const csvText = await readSource({ file: "offers/offers.csv" });

  await withServer(
    {
      "/offers.json": { contentType: "application/json; charset=utf-8", body: jsonText.text },
      "/offers.csv": { contentType: "text/csv; charset=utf-8", body: csvText.text },
    },
    async (baseUrl) => {
      const sourceJson = `smoke_url_json_${crypto.randomBytes(3).toString("hex")}`;
      const srcJson = await readSource({ url: `${baseUrl}/offers.json` });
      const fmtJson = detectFormat(srcJson.origin, srcJson.text);
      assert(fmtJson === "json", `expected url json format, got ${fmtJson}`);
      const offersJson = offersFromJson(srcJson.text);
      await ingestOffers({ offers: offersJson, sourceId: sourceJson, databaseUrl: config.databaseUrl });
      await assertCreativeExists({ databaseUrl: config.databaseUrl, sourceId: sourceJson, offerId: offersJson[0]!.offerId });

      const sourceCsv = `smoke_url_csv_${crypto.randomBytes(3).toString("hex")}`;
      const srcCsv = await readSource({ url: `${baseUrl}/offers.csv` });
      const fmtCsv = detectFormat(srcCsv.origin, srcCsv.text);
      assert(fmtCsv === "csv", `expected url csv format, got ${fmtCsv}`);
      const offersCsv = offersFromCsv(srcCsv.text);
      await ingestOffers({ offers: offersCsv, sourceId: sourceCsv, databaseUrl: config.databaseUrl });
      await assertCreativeExists({ databaseUrl: config.databaseUrl, sourceId: sourceCsv, offerId: offersCsv[0]!.offerId });
    },
  );
}

console.log("[ads-api] offers smoke ok");

