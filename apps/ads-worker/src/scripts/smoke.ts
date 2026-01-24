import http from "node:http";
import { createWorkerMetrics } from "../metrics.js";
import { startWorkerServer } from "../server.js";
import type { AdsWorkerConfig } from "../config.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function httpGet(url: string): Promise<{ status: number; text: string }> {
  const res = await fetch(url);
  const text = await res.text();
  return { status: res.status, text };
}

const metrics = createWorkerMetrics();

const config: AdsWorkerConfig = {
  adsApiBaseUrl: "http://localhost:8787",
  adminApiKey: "dev-admin-key",
  offersSchedulerIntervalMs: 0,
  offersSchedulerEnabled: false,
  offersSchedulerMaxConcurrency: 1,
  offersSchedulerMaxSourcesPerTick: 1,
  offersSchedulerJitterMs: 0,
  offersSchedulerSourceTimeoutMs: 1000,
  workerHost: "127.0.0.1",
  workerPort: 0, // ephemeral
  redisUrl: "redis://localhost:6379",
  offersSchedulerLockEnabled: false,
  offersSchedulerLockKey: "offers:scheduler:lock:v1",
  offersSchedulerLockTtlMs: 10_000,
};

const server = startWorkerServer(config, metrics);
assert(server, "expected worker server to start");

await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address();
assert(addr && typeof addr === "object", "expected server to have address");
const port = addr.port;

try {
  const health = await httpGet(`http://127.0.0.1:${port}/healthz`);
  assert(health.status === 200, `expected /healthz 200, got ${health.status}`);
  assert(health.text.trim() === "ok", "expected /healthz body to be ok");

  const prom = await httpGet(`http://127.0.0.1:${port}/metrics`);
  assert(prom.status === 200, `expected /metrics 200, got ${prom.status}`);
  assert(prom.text.includes("# HELP"), "expected prometheus exposition with HELP lines");
  assert(prom.text.includes("http_requests_total"), "expected http_requests_total metric");

  // not found
  const nf = await httpGet(`http://127.0.0.1:${port}/nope`);
  assert(nf.status === 404, `expected 404, got ${nf.status}`);

  // Ensure metrics reflected at least 3 requests.
  const prom2 = await httpGet(`http://127.0.0.1:${port}/metrics`);
  assert(prom2.status === 200, `expected /metrics 200, got ${prom2.status}`);
  assert(prom2.text.includes('http_requests_total{method="GET",route="/healthz",status_code="200"} 1'), "expected health counter");
  assert(prom2.text.includes('http_requests_total{method="GET",route="not_found",status_code="404"} 1'), "expected not_found counter");

  console.log("[ads-worker] smoke ok");
} finally {
  await new Promise<void>((resolve) => (server as http.Server).close(() => resolve()));
}

