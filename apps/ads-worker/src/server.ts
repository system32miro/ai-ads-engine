import http from "node:http";
import type { AdsWorkerConfig } from "./config.js";
import type { WorkerMetrics } from "./metrics.js";

function writeText(res: http.ServerResponse, status: number, body: string, contentType = "text/plain; charset=utf-8"): void {
  res.statusCode = status;
  res.setHeader("content-type", contentType);
  res.setHeader("cache-control", "no-store");
  res.end(body);
}

export function startWorkerServer(config: AdsWorkerConfig, metrics: WorkerMetrics): http.Server | null {
  if (config.workerPort < 0) {
    console.log("[ads-worker] http server disabled (WORKER_PORT<0)");
    return null;
  }

  const server = http.createServer((req, res) => {
    const method = req.method ?? "GET";
    const url = req.url ?? "/";

    if (url === "/healthz") {
      metrics.httpRequestsTotal.inc({ method, route: "/healthz", status_code: "200" });
      writeText(res, 200, "ok\n");
      return;
    }

    if (url === "/metrics") {
      metrics.httpRequestsTotal.inc({ method, route: "/metrics", status_code: "200" });
      writeText(res, 200, metrics.render());
      return;
    }

    metrics.httpRequestsTotal.inc({ method, route: "not_found", status_code: "404" });
    writeText(res, 404, "not found\n");
  });

  server.listen(config.workerPort, config.workerHost, () => {
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : config.workerPort;
    console.log(`[ads-worker] http listening on http://${config.workerHost}:${port}`);
  });

  return server;
}
