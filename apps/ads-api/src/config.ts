export type AdsApiConfig = {
  port: number;
  host: string;
  publicBaseUrl: string;
  tokenSecret: string;
  databaseUrl: string;
  redisUrl: string;
  adminApiKey: string;
  freqCapImpressionsPerDay: number;
  defaultCpmMicros: bigint;
  rolloutPercent: number;
  attributionWindowDays: number;
};

function requiredEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

function parseIntEnv(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function parseBigIntEnv(name: string, fallback: bigint): bigint {
  const raw = process.env[name];
  if (!raw) return fallback;
  try {
    return BigInt(raw);
  } catch {
    return fallback;
  }
}

export function loadConfig(): AdsApiConfig {
  const port = parseIntEnv("PORT", 8787);
  const host = process.env["HOST"] ?? "0.0.0.0";
  const publicBaseUrl = requiredEnv("PUBLIC_BASE_URL", `http://localhost:${port}`);
  const tokenSecret = requiredEnv("ADS_TOKEN_SECRET");
  const databaseUrl = requiredEnv("DATABASE_URL", "postgres://ads:ads@localhost:5433/ads");
  const redisUrl = requiredEnv("REDIS_URL", "redis://localhost:6379");
  const adminApiKey = requiredEnv("ADMIN_API_KEY", "dev-admin-key");
  const freqCapImpressionsPerDay = parseIntEnv("ADS_FREQ_CAP_IMPRESSIONS_PER_DAY", 10);
  const defaultCpmMicros = parseBigIntEnv("ADS_DEFAULT_CPM_MICROS", 1_000_000n);
  const rolloutPercent = parseIntEnv("ADS_ROLLOUT_PERCENT", 10);
  const attributionWindowDays = parseIntEnv("ADS_ATTRIBUTION_WINDOW_DAYS", 7);

  return {
    port,
    host,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ""),
    tokenSecret,
    databaseUrl,
    redisUrl,
    adminApiKey,
    freqCapImpressionsPerDay: Math.max(0, freqCapImpressionsPerDay),
    defaultCpmMicros: defaultCpmMicros > 0n ? defaultCpmMicros : 1_000_000n,
    rolloutPercent: Math.min(100, Math.max(0, rolloutPercent)),
    attributionWindowDays: Math.min(90, Math.max(1, attributionWindowDays)),
  };
}
