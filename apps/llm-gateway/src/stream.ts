import { TextDecoder, TextEncoder } from "node:util";

type StreamHooks = {
  onDone: () => Promise<string | null>;
};

export async function pipeOpenAiSseWithFinalChunk(
  upstream: ReadableStream<Uint8Array>,
  replyRaw: NodeJS.WritableStream,
  hooks: StreamHooks,
): Promise<void> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const reader = upstream.getReader();

  let buffered = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffered += decoder.decode(value, { stream: true });

    while (true) {
      const idx = buffered.indexOf("\n");
      if (idx === -1) break;
      const line = buffered.slice(0, idx + 1);
      buffered = buffered.slice(idx + 1);

      const trimmed = line.trim();
      if (trimmed === "data: [DONE]") {
        const finalLine = await hooks.onDone();
        if (finalLine) replyRaw.write(encoder.encode(finalLine));
        replyRaw.write(encoder.encode("data: [DONE]\n\n"));
        replyRaw.end();
        return;
      }

      replyRaw.write(encoder.encode(line));
    }
  }

  // If upstream didn't send [DONE], still try to append final chunk.
  const finalLine = await hooks.onDone();
  if (finalLine) replyRaw.write(encoder.encode(finalLine));
  replyRaw.end();
}

