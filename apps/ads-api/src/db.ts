import { Pool } from "pg";

export type DbPool = Pool;

export function createDbPool(databaseUrl: string): DbPool {
  return new Pool({ connectionString: databaseUrl });
}

