import type { RedisClient } from "./redis.js";

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtEpochSeconds: number;
};

function currentEpochSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function currentMinuteBucket(nowEpochSeconds: number): number {
  return Math.floor(nowEpochSeconds / 60);
}

export function rateLimitKey(parts: string[]): string {
  return `ads:rl:v1:${parts.join(":")}`;
}

export async function rateLimit(
  redis: RedisClient,
  key: string,
  limit: number,
  increment = 1,
): Promise<RateLimitResult> {
  const limitInt = Math.max(0, Math.trunc(limit));
  if (limitInt <= 0) {
    return { allowed: true, limit: 0, remaining: Number.POSITIVE_INFINITY, resetAtEpochSeconds: currentEpochSeconds() };
  }

  const now = currentEpochSeconds();
  const bucket = currentMinuteBucket(now);
  const bucketKey = `${key}:${bucket}`;

  const inc = Math.max(1, Math.trunc(increment));
  const count = Number(await redis.sendCommand(["INCRBY", bucketKey, String(inc)]));
  if (count === inc) {
    // Keep buckets around briefly for monitoring/debugging, but expire automatically.
    await redis.expire(bucketKey, 120);
  }

  const resetInSeconds = 60 - (now % 60);
  const resetAtEpochSeconds = now + resetInSeconds;

  const remaining = Math.max(0, limitInt - count);
  return {
    allowed: count <= limitInt,
    limit: limitInt,
    remaining,
    resetAtEpochSeconds,
  };
}

