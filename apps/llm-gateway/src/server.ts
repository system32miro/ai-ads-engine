import Fastify from "fastify";
import cors from "@fastify/cors";
import type { GatewayConfig } from "./config.js";
import { requireGatewayAuth } from "./auth.js";
import type { ChatCompletionsRequest, ChatCompletionsResponse } from "./openai-types.js";
import { callUpstream } from "./upstream.js";
import { buildDecideRequest, fetchBazaarContent, shouldInjectAds } from "./ads.js";
import { pipeOpenAiSseWithFinalChunk } from "./stream.js";
import { randomId } from "./ids.js";
import type { RedisClient } from "./redis.js";
import { gatewayRateLimitKey, rateLimit, rateLimitScopeFromRequest } from "./rate-limit.js";
import { createGatewayMetrics } from "./metrics.js";

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileOriginMatchers(origins: string[]): Array<string | RegExp> {
  const matchers: Array<string | RegExp> = [];
  for (const o of origins) {
    if (!o || o === "*") continue;
    if (o.includes("*")) {
      matchers.push(new RegExp(`^${escapeRegExp(o).replace(/\\\*/g, ".*")}$`));
    } else {
      matchers.push(o);
    }
  }
  return matchers;
}

function isOriginAllowed(origin: string, matchers: Array<string | RegExp>): boolean {
  for (const m of matchers) {
    if (typeof m === "string") {
      if (origin === m) return true;
    } else if (m.test(origin)) {
      return true;
    }
  }
  return false;
}

export type GatewayDeps = {
  config: GatewayConfig;
  redis: RedisClient;
};

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<{ timedOut: boolean; value: T | null }> {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
  const value = await Promise.race([promise, timeout]);
  return { timedOut: value === null, value: (value as T | null) ?? null };
}

export function buildGatewayServer(deps: GatewayDeps) {
  const { config, redis } = deps;
  const app = Fastify({ logger: true });
  const metrics = createGatewayMetrics();

  const corsMatchers = compileOriginMatchers(config.corsOrigins);
  void app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (config.corsAllowAll) return cb(null, true);
      return cb(null, isOriginAllowed(origin, corsMatchers));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["content-type", "authorization", "x-publisher-api-key"],
    exposedHeaders: ["x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "retry-after"],
  });

  app.addHook("onSend", async (_req, reply, payload) => {
    if (!reply.hasHeader("x-content-type-options")) reply.header("x-content-type-options", "nosniff");
    if (!reply.hasHeader("referrer-policy")) reply.header("referrer-policy", "no-referrer");
    if (!reply.hasHeader("x-frame-options")) reply.header("x-frame-options", "DENY");
    if (!reply.hasHeader("permissions-policy")) reply.header("permissions-policy", "interest-cohort=()");
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
    return payload;
  });

  app.addHook("onResponse", async (req, reply) => {
    const route = req.routeOptions?.url ?? "unknown";
    metrics.httpRequestsTotal.inc({
      method: req.method,
      route,
      status_code: String(reply.statusCode),
    });
  });

  app.get("/metrics", async (_req, reply) => {
    return reply
      .header("content-type", "text/plain; version=0.0.4; charset=utf-8")
      .send(metrics.render());
  });

  app.get("/healthz", async () => ({ ok: true }));

  app.post("/v1/chat/completions", async (req, reply) => {
    if (!requireGatewayAuth(req.headers, config.gatewayApiKey)) {
      return reply.status(401).send({ error: "unauthorized" });
    }

    const publisherApiKey = typeof req.headers["x-publisher-api-key"] === "string" ? req.headers["x-publisher-api-key"] : null;
    if (config.rateLimitChatPerMinute > 0) {
      const rlScope = rateLimitScopeFromRequest(publisherApiKey, req.ip);
      const rl = await rateLimit(
        redis,
        gatewayRateLimitKey([rlScope.scope, rlScope.id, "chat"]),
        config.rateLimitChatPerMinute,
        1,
      );
      reply.header("x-ratelimit-limit", String(rl.limit));
      reply.header("x-ratelimit-remaining", String(rl.remaining));
      reply.header("x-ratelimit-reset", String(rl.resetAtEpochSeconds));
      if (!rl.allowed) {
        reply.header("retry-after", String(Math.max(1, rl.resetAtEpochSeconds - Math.floor(Date.now() / 1000))));
        return reply.status(429).send({ error: "rate_limited" });
      }
    }

    const input = req.body as ChatCompletionsRequest;
    if (!input || typeof input !== "object") {
      return reply.status(400).send({ error: "invalid_request" });
    }

    const wantsStream = input.stream === true;
    const mode = wantsStream ? "stream" : "non_stream";
    const surfaceEligible = shouldInjectAds(input);
    const decideReq = buildDecideRequest(input);

    const eligibleToInject = surfaceEligible && !!decideReq && !!publisherApiKey;
    if (!eligibleToInject) {
      const reason = !surfaceEligible
        ? "ineligible_surface"
        : !decideReq
          ? "missing_query"
          : !publisherApiKey
            ? "missing_publisher_api_key"
            : "unknown";
      metrics.gatewayAdsInjectionSkippedTotal.inc({ mode, reason });
    }

    const bazaarPromise = eligibleToInject
      ? fetchBazaarContent(config, decideReq!, publisherApiKey!)
      : Promise.resolve(null);

    const upstreamRes = await callUpstream(config, input);

    if (wantsStream) {
      if (!upstreamRes.body) return reply.status(502).send({ error: "upstream_no_body" });
      reply.raw.writeHead(upstreamRes.status, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
      });

      const created = Math.floor(Date.now() / 1000);
      const id = randomId("chatcmpl");
      const model = input.model ?? "unknown";

      await pipeOpenAiSseWithFinalChunk(upstreamRes.body, reply.raw, {
        onDone: async () => {
          // Try to attach bazaar_content without delaying the stream too much.
          const { timedOut, value: bazaar } = await withTimeout(bazaarPromise, 200);
          if (timedOut) metrics.gatewayAdsInjectionTimeoutTotal.inc({ mode });
          if (!bazaar) {
            if (eligibleToInject && !timedOut) metrics.gatewayAdsInjectionMissTotal.inc({ mode });
            return null;
          }
          metrics.gatewayAdsInjectedTotal.inc({ mode });

          const chunk = {
            id,
            object: "chat.completion.chunk",
            created,
            model,
            choices: [],
            bazaar_content: bazaar,
          };
          return `data: ${JSON.stringify(chunk)}\n\n`;
        },
      });

      return reply;
    }

    const json = (await upstreamRes.json()) as ChatCompletionsResponse;
    const bazaar = await bazaarPromise;
    if (bazaar) {
      metrics.gatewayAdsInjectedTotal.inc({ mode });
      (json as Record<string, unknown>)["bazaar_content"] = bazaar;
    } else if (eligibleToInject) {
      metrics.gatewayAdsInjectionMissTotal.inc({ mode });
    }

    return reply.status(upstreamRes.status).send(json);
  });

  return app;
}
