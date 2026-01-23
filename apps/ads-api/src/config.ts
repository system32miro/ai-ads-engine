export type AdsApiConfig = {
  port: number;
  host: string;
  publicBaseUrl: string;
  corsOrigins: string[];
  corsAllowAll: boolean;
  tokenSecret: string;
  databaseUrl: string;
  redisUrl: string;
  adminApiKey: string;
  freqCapImpressionsPerDay: number;
  defaultCpmMicros: bigint;
  rolloutPercent: number;
  attributionWindowDays: number;
  rateLimitDecidePerMinute: number;
  rateLimitEventsPerMinute: number;
  rateLimitRedirectPerMinute: number;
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

function parseCsvEnv(name: string, fallback: string): string[] {
  const raw = process.env[name] ?? fallback;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function loadConfig(): AdsApiConfig {
  const port = parseIntEnv("PORT", 8787);
  const host = process.env["HOST"] ?? "0.0.0.0";
  const publicBaseUrl = requiredEnv("PUBLIC_BASE_URL", `http://localhost:${port}`);
  const corsOrigins = parseCsvEnv(
    "ADS_CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8788",
  );
  const corsAllowAll = corsOrigins.includes("*");
  const tokenSecret = requiredEnv("ADS_TOKEN_SECRET");
  const databaseUrl = requiredEnv("DATABASE_URL", "postgres://ads:ads@localhost:5433/ads");
  const redisUrl = requiredEnv("REDIS_URL", "redis://localhost:6379");
  const adminApiKey = requiredEnv("ADMIN_API_KEY", "dev-admin-key");
  const freqCapImpressionsPerDay = parseIntEnv("ADS_FREQ_CAP_IMPRESSIONS_PER_DAY", 10);
  const defaultCpmMicros = parseBigIntEnv("ADS_DEFAULT_CPM_MICROS", 1_000_000n);
  const rolloutPercent = parseIntEnv("ADS_ROLLOUT_PERCENT", 10);
  const attributionWindowDays = parseIntEnv("ADS_ATTRIBUTION_WINDOW_DAYS", 7);
  const rateLimitDecidePerMinute = parseIntEnv("ADS_RATE_LIMIT_DECIDE_PER_MIN", 0);
  const rateLimitEventsPerMinute = parseIntEnv("ADS_RATE_LIMIT_EVENTS_PER_MIN", 0);
  const rateLimitRedirectPerMinute = parseIntEnv("ADS_RATE_LIMIT_REDIRECT_PER_MIN", 0);

  return {
    port,
    host,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ""),
    corsOrigins,
    corsAllowAll,
    tokenSecret,
    databaseUrl,
    redisUrl,
    adminApiKey,
    freqCapImpressionsPerDay: Math.max(0, freqCapImpressionsPerDay),
    defaultCpmMicros: defaultCpmMicros > 0n ? defaultCpmMicros : 1_000_000n,
    rolloutPercent: Math.min(100, Math.max(0, rolloutPercent)),
    attributionWindowDays: Math.min(90, Math.max(1, attributionWindowDays)),
    rateLimitDecidePerMinute: Math.max(0, rateLimitDecidePerMinute),
    rateLimitEventsPerMinute: Math.max(0, rateLimitEventsPerMinute),
    rateLimitRedirectPerMinute: Math.max(0, rateLimitRedirectPerMinute),
  };
}
