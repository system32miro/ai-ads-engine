import { loadConfig } from "./config.js";
import { startOffersScheduler } from "./offers-scheduler.js";
import { createWorkerMetrics } from "./metrics.js";
import { startWorkerServer } from "./server.js";
import { createRedisClient, closeRedisClient } from "./redis.js";

console.log("[ads-worker] started");

const config = loadConfig();
const metrics = createWorkerMetrics();
startWorkerServer(config, metrics);

let redis: Awaited<ReturnType<typeof createRedisClient>> | null = null;
try {
  redis = await createRedisClient(config.redisUrl);
} catch (err) {
  console.log(`[ads-worker] failed to connect redis, running without lock: ${String(err)}`);
}

startOffersScheduler({ config, metrics, redis });

const shutdown = async () => {
  if (redis) await closeRedisClient(redis);
  process.exit(0);
};
process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});

setInterval(() => {
  console.log("[ads-worker] heartbeat", new Date().toISOString());
}, 30_000);
