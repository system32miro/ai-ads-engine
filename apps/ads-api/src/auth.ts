export function getBearerToken(headers: Record<string, unknown>): string | null {
  const auth = headers["authorization"];
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice("bearer ".length).trim() || null;
  }
  return null;
}

export function getHeaderApiKey(headers: Record<string, unknown>, headerName: string): string | null {
  const value = headers[headerName];
  if (typeof value !== "string") return null;
  return value.trim() || null;
}

export function getAdminKeyFromHeaders(headers: Record<string, unknown>): string | null {
  return getBearerToken(headers) ?? getHeaderApiKey(headers, "x-admin-api-key");
}

export function getPublisherKeyFromHeaders(headers: Record<string, unknown>): string | null {
  // Keep publisher keys separate from admin/gateway bearer tokens.
  return getHeaderApiKey(headers, "x-publisher-api-key");
}
