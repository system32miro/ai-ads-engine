import crypto from "node:crypto";
import type { AdsWorkerConfig } from "./config.js";
import type { WorkerMetrics } from "./metrics.js";
import type { RedisClient } from "./redis.js";
import { acquireLock, releaseLock } from "./lock.js";

type OfferSource = {
  id: string;
  status: string;
  publisherId: string | null;
  sourceId: string;
  url: string;
};

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`fetch_failed:${res.status}:${text.slice(0, 200)}`);
    }
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timeout);
  }
}

function jitterMs(maxJitterMs: number): number {
  if (maxJitterMs <= 0) return 0;
  return Math.floor(Math.random() * maxJitterMs);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        controller.signal.addEventListener("abort", () => reject(new Error(`timeout:${label}`)));
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function listOfferSources(config: AdsWorkerConfig): Promise<OfferSource[]> {
  const url = `${config.adsApiBaseUrl}/v1/admin/offer-sources?status=active`;
  const json = (await fetchJson(url, {
    method: "GET",
    headers: { "x-admin-api-key": config.adminApiKey },
  }, config.offersSchedulerSourceTimeoutMs)) as { offerSources?: unknown };

  const sources = Array.isArray(json.offerSources) ? json.offerSources : [];
  return sources
    .map((s) => s as Partial<OfferSource>)
    .filter((s) => typeof s.id === "string" && typeof s.url === "string" && typeof s.sourceId === "string")
    .map((s) => ({
      id: s.id!,
      status: s.status ?? "active",
      publisherId: (typeof s.publisherId === "string" ? s.publisherId : null) as string | null,
      sourceId: s.sourceId!,
      url: s.url!,
    }));
}

async function runOfferSource(
  config: AdsWorkerConfig,
  id: string,
): Promise<{
  status: string;
  offers?: number;
}> {
  const url = `${config.adsApiBaseUrl}/v1/admin/offer-sources/${encodeURIComponent(id)}/run`;
  const json = (await fetchJson(url, {
    method: "POST",
    headers: { "x-admin-api-key": config.adminApiKey },
  }, config.offersSchedulerSourceTimeoutMs)) as { status?: unknown; offers?: unknown };
  const status = typeof json.status === "string" ? json.status : "unknown";
  const offers = typeof json.offers === "number" && Number.isFinite(json.offers) ? Math.trunc(json.offers) : undefined;
  return { status, offers };
}

export async function runOffersSchedulerOnce(config: AdsWorkerConfig, metrics: WorkerMetrics): Promise<void> {
  const sources = await listOfferSources(config);
  if (!sources.length) {
    console.log("[ads-worker] offers: no active sources");
    return;
  }

  const selected = sources.slice(0, config.offersSchedulerMaxSourcesPerTick);
  console.log(`[ads-worker] offers: running ${selected.length}/${sources.length} source(s)`);

  let idx = 0;
  const concurrency = Math.min(config.offersSchedulerMaxConcurrency, selected.length);
  const runners = new Array(concurrency).fill(0).map(async () => {
    while (true) {
      const i = idx;
      idx += 1;
      const s = selected[i];
      if (!s) return;

      const scope = s.publisherId ? "direct" : "network";
      const startedAt = Date.now();

      try {
        const j = jitterMs(config.offersSchedulerJitterMs);
        if (j) await sleepMs(j);

        const result = await withTimeout(
          runOfferSource(config, s.id),
          config.offersSchedulerSourceTimeoutMs,
          "offer_source_run",
        );
        const durationMs = Date.now() - startedAt;

        metrics.offersIngestRunsTotal.inc({ status: result.status, scope });
        metrics.offersIngestDurationMs.observe({ status: result.status, scope }, durationMs);
        if (result.status === "ingested" && typeof result.offers === "number") {
          metrics.offersIngestOffersTotal.inc({ scope }, result.offers);
        }

        console.log(`[ads-worker] offers: ok status=${result.status} sourceId=${s.sourceId} scope=${scope}`);
      } catch (err) {
        const durationMs = Date.now() - startedAt;
        metrics.offersIngestRunsTotal.inc({ status: "error", scope });
        metrics.offersIngestDurationMs.observe({ status: "error", scope }, durationMs);
        console.log(`[ads-worker] offers: failed sourceId=${s.sourceId} scope=${scope} err=${String(err)}`);
      }
    }
  });

  await Promise.all(runners);
}

export function startOffersScheduler(params: {
  config: AdsWorkerConfig;
  metrics: WorkerMetrics;
  redis?: RedisClient | null;
}): void {
  const { config, metrics, redis } = params;
  if (!config.offersSchedulerEnabled) {
    console.log("[ads-worker] offers scheduler disabled (OFFERS_SCHEDULER_INTERVAL_MS=0)");
    return;
  }

  const tick = async () => {
    const lockKey = config.offersSchedulerLockKey;
    const lockValue = crypto.randomBytes(16).toString("hex");

    if (config.offersSchedulerLockEnabled && redis) {
      metrics.offersSchedulerLockTotal.inc({ result: "attempt" });
      const acquired = await acquireLock({
        redis,
        key: lockKey,
        value: lockValue,
        ttlMs: config.offersSchedulerLockTtlMs,
      });

      if (!acquired) {
        metrics.offersSchedulerLockTotal.inc({ result: "contended" });
        metrics.offersSchedulerTicksTotal.inc({ result: "skipped_locked" });
        console.log("[ads-worker] offers: skipped tick (lock contended)");
        return;
      }

      metrics.offersSchedulerLockTotal.inc({ result: "acquired" });
      try {
        await runOffersSchedulerOnce(config, metrics);
        metrics.offersSchedulerTicksTotal.inc({ result: "ok" });
      } catch (err) {
        metrics.offersSchedulerTicksTotal.inc({ result: "error" });
        console.log(`[ads-worker] offers scheduler error: ${String(err)}`);
      } finally {
        await releaseLock({ redis, key: lockKey, value: lockValue });
        metrics.offersSchedulerLockTotal.inc({ result: "released" });
      }
      return;
    }

    try {
      await runOffersSchedulerOnce(config, metrics);
      metrics.offersSchedulerTicksTotal.inc({ result: "ok" });
    } catch (err) {
      metrics.offersSchedulerTicksTotal.inc({ result: "error" });
      console.log(`[ads-worker] offers scheduler error: ${String(err)}`);
    }
  };

  void tick();
  setInterval(() => {
    void tick();
  }, config.offersSchedulerIntervalMs);
}
