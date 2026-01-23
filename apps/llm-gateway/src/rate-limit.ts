import crypto from "node:crypto";
import type { RedisClient } from "./redis.js";

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtEpochSeconds: number;
};

function nowEpochSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function minuteBucket(now: number): number {
  return Math.floor(now / 60);
}

function hashId(input: string): string {
  return crypto.createHash("sha256").update(input).digest("base64url");
}

export function gatewayRateLimitKey(parts: string[]): string {
  return `gw:rl:v1:${parts.join(":")}`;
}

export async function rateLimit(
  redis: RedisClient,
  key: string,
  limit: number,
  increment = 1,
): Promise<RateLimitResult> {
  const limitInt = Math.max(0, Math.trunc(limit));
  if (limitInt <= 0) {
    return { allowed: true, limit: 0, remaining: Number.POSITIVE_INFINITY, resetAtEpochSeconds: nowEpochSeconds() };
  }

  const now = nowEpochSeconds();
  const bucket = minuteBucket(now);
  const bucketKey = `${key}:${bucket}`;

  const inc = Math.max(1, Math.trunc(increment));
  const count = Number(await redis.sendCommand(["INCRBY", bucketKey, String(inc)]));
  if (count === inc) await redis.expire(bucketKey, 120);

  const resetAtEpochSeconds = now + (60 - (now % 60));
  const remaining = Math.max(0, limitInt - count);
  return { allowed: count <= limitInt, limit: limitInt, remaining, resetAtEpochSeconds };
}

export function rateLimitScopeFromRequest(publisherApiKey: string | null, ip: string): { scope: string; id: string } {
  if (publisherApiKey && publisherApiKey.trim().length) {
    return { scope: "pub", id: hashId(publisherApiKey.trim()) };
  }
  const safeIp = (ip || "unknown").replace(/[^a-zA-Z0-9:._-]/g, "_");
  return { scope: "ip", id: safeIp };
}

