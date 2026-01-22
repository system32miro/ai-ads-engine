import { loadConfig } from "../config.js";
import { createDbPool } from "../db.js";
import { runMigrations } from "../migrate.js";

const config = loadConfig();
const db = createDbPool(config.databaseUrl);

await runMigrations(db);

await db.end();
console.log("[ads-api] migrations applied");

