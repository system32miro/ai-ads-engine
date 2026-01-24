export type AdsWorkerConfig = {
  adsApiBaseUrl: string;
  adminApiKey: string;
  offersSchedulerIntervalMs: number;
  offersSchedulerEnabled: boolean;
  offersSchedulerMaxConcurrency: number;
  offersSchedulerMaxSourcesPerTick: number;
  offersSchedulerJitterMs: number;
  offersSchedulerSourceTimeoutMs: number;
  workerHost: string;
  workerPort: number;
  redisUrl: string;
  offersSchedulerLockEnabled: boolean;
  offersSchedulerLockKey: string;
  offersSchedulerLockTtlMs: number;
};

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim().length) throw new Error(`Missing required env var: ${name}`);
  return value.trim();
}

function parseIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function loadConfig(): AdsWorkerConfig {
  const adsApiBaseUrl = (process.env["ADS_API_BASE_URL"] ?? "http://localhost:8787").replace(/\/+$/, "");
  const adminApiKey = requiredEnv("ADMIN_API_KEY");
  const offersSchedulerIntervalMs = Math.max(0, parseIntEnv("OFFERS_SCHEDULER_INTERVAL_MS", 300_000));
  const offersSchedulerMaxConcurrency = Math.max(1, parseIntEnv("OFFERS_SCHEDULER_MAX_CONCURRENCY", 2));
  const offersSchedulerMaxSourcesPerTick = Math.max(1, parseIntEnv("OFFERS_SCHEDULER_MAX_SOURCES_PER_TICK", 50));
  const offersSchedulerJitterMs = Math.max(0, parseIntEnv("OFFERS_SCHEDULER_JITTER_MS", 500));
  const offersSchedulerSourceTimeoutMs = Math.max(1_000, parseIntEnv("OFFERS_SCHEDULER_SOURCE_TIMEOUT_MS", 15_000));
  const workerHost = process.env["WORKER_HOST"] ?? "0.0.0.0";
  const workerPort = parseIntEnv("WORKER_PORT", 8790);
  const redisUrl = (process.env["OFFERS_SCHEDULER_REDIS_URL"] ?? process.env["REDIS_URL"] ?? "redis://localhost:6379").trim();
  const offersSchedulerLockKey = (process.env["OFFERS_SCHEDULER_LOCK_KEY"] ?? "offers:scheduler:lock:v1").trim();
  const offersSchedulerLockTtlMs = Math.max(1_000, parseIntEnv("OFFERS_SCHEDULER_LOCK_TTL_MS", offersSchedulerIntervalMs * 2));
  const offersSchedulerLockEnabled = parseIntEnv("OFFERS_SCHEDULER_LOCK_ENABLED", 1) !== 0;

  return {
    adsApiBaseUrl,
    adminApiKey,
    offersSchedulerIntervalMs,
    offersSchedulerEnabled: offersSchedulerIntervalMs > 0,
    offersSchedulerMaxConcurrency,
    offersSchedulerMaxSourcesPerTick,
    offersSchedulerJitterMs,
    offersSchedulerSourceTimeoutMs,
    workerHost,
    workerPort,
    redisUrl,
    offersSchedulerLockEnabled,
    offersSchedulerLockKey,
    offersSchedulerLockTtlMs,
  };
}
