import { loadGatewayConfig } from "./config.js";
import { buildGatewayServer } from "./server.js";
import { createRedisClient } from "./redis.js";

const config = loadGatewayConfig();
const redis = await createRedisClient(config.redisUrl);
const app = buildGatewayServer({ config, redis });

app.addHook("onClose", async () => {
  await redis.quit();
});

await app.listen({ port: config.port, host: config.host });
