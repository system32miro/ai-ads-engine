import { buildServer } from "./server.js";
import { loadConfig } from "./config.js";
import { createDbPool } from "./db.js";
import { runMigrations } from "./migrate.js";
import { createRedisClient } from "./redis.js";
import { seedIfEmpty } from "./seed.js";

const config = loadConfig();
const db = createDbPool(config.databaseUrl);
await runMigrations(db);
await seedIfEmpty(db);

const redis = await createRedisClient(config.redisUrl);

const app = buildServer({ config, db, redis });
app.addHook("onClose", async () => {
  await redis.quit();
  await db.end();
});

await app.listen({ port: config.port, host: config.host });
