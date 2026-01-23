export type GatewayConfig = {
  port: number;
  host: string;
  publicBaseUrl: string;
  corsOrigins: string[];
  corsAllowAll: boolean;
  gatewayApiKey: string | null;
  redisUrl: string;
  rateLimitChatPerMinute: number;
  adsApiBaseUrl: string;
  upstreamBaseUrl: string;
  upstreamApiKey: string | null;
  upstreamTimeoutMs: number;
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

function parseCsvEnv(name: string, fallback: string): string[] {
  const raw = process.env[name] ?? fallback;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function loadGatewayConfig(): GatewayConfig {
  const port = parseIntEnv("GATEWAY_PORT", 8788);
  const host = process.env["GATEWAY_HOST"] ?? "0.0.0.0";
  const publicBaseUrl = requiredEnv("GATEWAY_PUBLIC_BASE_URL", `http://localhost:${port}`);
  const corsOrigins = parseCsvEnv(
    "GATEWAY_CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8788",
  );
  const corsAllowAll = corsOrigins.includes("*");
  const adsApiBaseUrl = requiredEnv("ADS_API_BASE_URL", "http://localhost:8787");
  const redisUrl = requiredEnv("GATEWAY_REDIS_URL", process.env["REDIS_URL"] ?? "redis://localhost:6379");
  const upstreamBaseUrl = requiredEnv("LLM_UPSTREAM_BASE_URL", "https://api.openai.com");
  const upstreamApiKey = process.env["LLM_UPSTREAM_API_KEY"] ?? null;
  const gatewayApiKey = process.env["GATEWAY_API_KEY"] ?? null;
  const upstreamTimeoutMs = parseIntEnv("LLM_UPSTREAM_TIMEOUT_MS", 60_000);
  const rateLimitChatPerMinute = parseIntEnv("GATEWAY_RATE_LIMIT_PER_MIN", 0);

  return {
    port,
    host,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ""),
    corsOrigins,
    corsAllowAll,
    gatewayApiKey: gatewayApiKey?.trim() || null,
    redisUrl: redisUrl.replace(/\/+$/, ""),
    rateLimitChatPerMinute: Math.max(0, rateLimitChatPerMinute),
    adsApiBaseUrl: adsApiBaseUrl.replace(/\/+$/, ""),
    upstreamBaseUrl: upstreamBaseUrl.replace(/\/+$/, ""),
    upstreamApiKey: upstreamApiKey?.trim() || null,
    upstreamTimeoutMs: Math.min(180_000, Math.max(1_000, upstreamTimeoutMs)),
  };
}
