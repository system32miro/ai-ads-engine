import { createClient } from "redis";

export type RedisClient = ReturnType<typeof createClient>;

export async function createRedisClient(redisUrl: string): Promise<RedisClient> {
  const client = createClient({ url: redisUrl });
  await client.connect();
  return client;
}

