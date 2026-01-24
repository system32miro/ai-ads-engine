import type { RedisClient } from "./redis.js";

const RELEASE_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  else
    return 0
  end
`;

export async function acquireLock(params: {
  redis: RedisClient;
  key: string;
  value: string;
  ttlMs: number;
}): Promise<boolean> {
  const res = await params.redis.set(params.key, params.value, { NX: true, PX: params.ttlMs });
  return res === "OK";
}

export async function releaseLock(params: { redis: RedisClient; key: string; value: string }): Promise<void> {
  try {
    await params.redis.eval(RELEASE_SCRIPT, { keys: [params.key], arguments: [params.value] });
  } catch {
    // ignore
  }
}

