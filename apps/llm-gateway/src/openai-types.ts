export type ChatCompletionRole = "system" | "user" | "assistant" | "tool";

export type ChatCompletionMessage = {
  role: ChatCompletionRole;
  content?: string | null;
  name?: string;
};

export type ChatCompletionsRequest = {
  model: string;
  messages: ChatCompletionMessage[];
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;

  // Optional extension for ads injection (ignored by OpenAI-compatible clients).
  ai_ads?: {
    surface?: "search" | "browse" | "chat" | "other";
    adUnitId?: string;
    maxAds?: number;
    user?: {
      tier?: "free" | "go" | "plus" | "pro" | "business" | "enterprise" | "unknown";
      country?: string;
      stableIdHash?: string;
      stableId?: string;
      consent?: { tracking?: boolean; personalization?: boolean };
    };
  };
};

export type ChatCompletionsResponse = Record<string, unknown> & {
  id: string;
  object: "chat.completion";
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: { role: "assistant"; content: string | null };
    finish_reason: string | null;
  }>;
};

