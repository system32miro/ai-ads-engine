import type { GatewayConfig } from "./config.js";
import type { ChatCompletionsRequest } from "./openai-types.js";
import { randomId } from "./ids.js";

export type UpstreamResponse = {
  status: number;
  headers: Headers;
  body: ReadableStream<Uint8Array> | null;
  json: () => Promise<unknown>;
};

export function sanitizeForUpstream(input: ChatCompletionsRequest): ChatCompletionsRequest {
  const clone: ChatCompletionsRequest = { ...input };
  delete (clone as Record<string, unknown>)["ai_ads"];
  return clone;
}

export async function callUpstream(
  config: GatewayConfig,
  input: ChatCompletionsRequest,
): Promise<UpstreamResponse> {
  if (config.upstreamBaseUrl === "mock") {
    const created = Math.floor(Date.now() / 1000);
    const id = randomId("chatcmpl");
    const lastUser =
      [...(input.messages ?? [])].reverse().find((m) => m?.role === "user" && typeof m.content === "string")
        ?.content ?? "";
    const content = `Mock reply: ${String(lastUser).slice(0, 2000)}`;

    if (input.stream) {
      const encoder = new TextEncoder();
      const chunk1 = {
        id,
        object: "chat.completion.chunk",
        created,
        model: input.model ?? "mock",
        choices: [{ index: 0, delta: { role: "assistant", content: content.slice(0, 20) }, finish_reason: null }],
      };
      const chunk2 = {
        id,
        object: "chat.completion.chunk",
        created,
        model: input.model ?? "mock",
        choices: [{ index: 0, delta: { content: content.slice(20) }, finish_reason: null }],
      };
      const done = {
        id,
        object: "chat.completion.chunk",
        created,
        model: input.model ?? "mock",
        choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      };
      const payload =
        `data: ${JSON.stringify(chunk1)}\n\n` +
        `data: ${JSON.stringify(chunk2)}\n\n` +
        `data: ${JSON.stringify(done)}\n\n` +
        "data: [DONE]\n\n";

      return {
        status: 200,
        headers: new Headers({ "content-type": "text/event-stream" }),
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(payload));
            controller.close();
          },
        }),
        json: async () => ({}),
      };
    }

    return {
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      body: null,
      json: async () => ({
        id,
        object: "chat.completion",
        created,
        model: input.model ?? "mock",
        choices: [
          { index: 0, message: { role: "assistant", content }, finish_reason: "stop" },
        ],
      }),
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.upstreamTimeoutMs);
  try {
    const res = await fetch(`${config.upstreamBaseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(config.upstreamApiKey ? { authorization: `Bearer ${config.upstreamApiKey}` } : {}),
      },
      body: JSON.stringify(sanitizeForUpstream(input)),
      signal: controller.signal,
    });
    return {
      status: res.status,
      headers: res.headers,
      body: res.body,
      json: () => res.json(),
    };
  } finally {
    clearTimeout(timeout);
  }
}
