import Fastify from "fastify";
import cors from "@fastify/cors";
import type { GatewayConfig } from "./config.js";
import { requireGatewayAuth } from "./auth.js";
import type { ChatCompletionsRequest, ChatCompletionsResponse } from "./openai-types.js";
import { callUpstream } from "./upstream.js";
import { buildDecideRequest, fetchBazaarContent, shouldInjectAds } from "./ads.js";
import { pipeOpenAiSseWithFinalChunk } from "./stream.js";
import { randomId } from "./ids.js";

export type GatewayDeps = {
  config: GatewayConfig;
};

export function buildGatewayServer(deps: GatewayDeps) {
  const { config } = deps;
  const app = Fastify({ logger: true });

  void app.register(cors, { origin: true, methods: ["GET", "POST", "OPTIONS"] });

  app.get("/healthz", async () => ({ ok: true }));

  app.post("/v1/chat/completions", async (req, reply) => {
    if (!requireGatewayAuth(req.headers, config.gatewayApiKey)) {
      return reply.status(401).send({ error: "unauthorized" });
    }

    const input = req.body as ChatCompletionsRequest;
    if (!input || typeof input !== "object") {
      return reply.status(400).send({ error: "invalid_request" });
    }

    const wantsStream = input.stream === true;
    const decideReq = buildDecideRequest(input);
    const bazaarPromise =
      decideReq && shouldInjectAds(input) ? fetchBazaarContent(config, decideReq) : Promise.resolve(null);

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
          const bazaar = await Promise.race([
            bazaarPromise,
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 200)),
          ]);
          if (!bazaar) return null;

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
    if (bazaar) (json as Record<string, unknown>)["bazaar_content"] = bazaar;

    return reply.status(upstreamRes.status).send(json);
  });

  return app;
}

