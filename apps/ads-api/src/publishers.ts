import crypto from "node:crypto";
import type { DbPool } from "./db.js";

export function hashApiKey(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("base64url");
}

export type PublisherAuth = {
  publisherId: string;
  publisherKeyId: string;
  scopes: string[];
};

export async function resolvePublisherAuthFromApiKey(db: DbPool, apiKey: string): Promise<PublisherAuth | null> {
  const keyHash = hashApiKey(apiKey);
  const res = await db.query<{ publisher_id: string; id: string; scopes: string[] | null }>(
    `
      UPDATE publisher_api_keys
      SET last_used_at = now()
      WHERE key_hash = $1 AND revoked_at IS NULL
      RETURNING publisher_id, id::text AS id, scopes
    `,
    [keyHash],
  );

  const row = res.rows[0];
  if (!row) return null;
  return {
    publisherId: row.publisher_id,
    publisherKeyId: row.id,
    scopes: row.scopes ?? [],
  };
}
