function getBearerToken(headers: Record<string, unknown>): string | null {
  const auth = headers["authorization"];
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice("bearer ".length).trim() || null;
  }
  return null;
}

export function requireGatewayAuth(headers: Record<string, unknown>, apiKey: string | null): boolean {
  if (!apiKey) return true; // dev mode
  const token = getBearerToken(headers);
  return !!token && token === apiKey;
}

