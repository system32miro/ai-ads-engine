import { createClient } from "redis";

export type RedisClient = ReturnType<typeof createClient>;

export async function createRedisClient(redisUrl: string): Promise<RedisClient> {
  const client = createClient({ url: redisUrl });
  client.on("error", (err: unknown) => {
    console.log(`[ads-worker] redis error: ${String(err)}`);
  });
  await client.connect();
  return client;
}

export async function closeRedisClient(client: RedisClient): Promise<void> {
  try {
    await client.quit();
  } catch {
    try {
      await client.disconnect();
    } catch {
      // ignore
    }
  }
}
