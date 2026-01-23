export type GatewayConfig = {
  port: number;
  host: string;
  publicBaseUrl: string;
  gatewayApiKey: string | null;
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

export function loadGatewayConfig(): GatewayConfig {
  const port = parseIntEnv("GATEWAY_PORT", 8788);
  const host = process.env["GATEWAY_HOST"] ?? "0.0.0.0";
  const publicBaseUrl = requiredEnv("GATEWAY_PUBLIC_BASE_URL", `http://localhost:${port}`);
  const adsApiBaseUrl = requiredEnv("ADS_API_BASE_URL", "http://localhost:8787");
  const upstreamBaseUrl = requiredEnv("LLM_UPSTREAM_BASE_URL", "https://api.openai.com");
  const upstreamApiKey = process.env["LLM_UPSTREAM_API_KEY"] ?? null;
  const gatewayApiKey = process.env["GATEWAY_API_KEY"] ?? null;
  const upstreamTimeoutMs = parseIntEnv("LLM_UPSTREAM_TIMEOUT_MS", 60_000);

  return {
    port,
    host,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ""),
    gatewayApiKey: gatewayApiKey?.trim() || null,
    adsApiBaseUrl: adsApiBaseUrl.replace(/\/+$/, ""),
    upstreamBaseUrl: upstreamBaseUrl.replace(/\/+$/, ""),
    upstreamApiKey: upstreamApiKey?.trim() || null,
    upstreamTimeoutMs: Math.min(180_000, Math.max(1_000, upstreamTimeoutMs)),
  };
}

