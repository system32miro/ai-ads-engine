import crypto from "node:crypto";
import type { RedisClient } from "./redis.js";

type JwtHeader = {
  alg: "HS256";
  typ: "JWT";
};

export type AdTokenClaims = {
  v: 1;
  iat: number;
  exp: number;
  publisherId?: string;
  trackingAllowed?: boolean;
  stableIdHash?: string;
  adInstanceId: string;
  creativeId: string;
  advertiserId: string;
  campaignId?: string;
  adUnitId: string;
  adsRequestId: string;
  targetUrl: string;
};

function tokenKey(tokenId: string): string {
  return `ads:token:v1:${tokenId}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function signTokenId(secret: string, tokenId: string): string {
  return crypto.createHmac("sha256", secret).update(tokenId).digest("base64url");
}

export function generateTokenId(bytes = 16): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function extractOpaqueTokenId(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [tokenId] = parts;
  return tokenId && tokenId.length ? tokenId : null;
}

export async function storeAdToken(
  redis: RedisClient,
  secret: string,
  claims: Omit<AdTokenClaims, "v">,
): Promise<string> {
  const tokenId = generateTokenId(16);
  const sig = signTokenId(secret, tokenId);
  const token = `${tokenId}.${sig}`;

  const payload: AdTokenClaims = { v: 1, ...claims };
  const ttlSeconds = Math.max(1, payload.exp - Math.floor(Date.now() / 1000));

  await redis.set(tokenKey(tokenId), JSON.stringify(payload), { EX: ttlSeconds });
  return token;
}

export async function verifyAdToken(
  redis: RedisClient,
  secret: string,
  token: string,
): Promise<AdTokenClaims | null> {
  // v2 (opaque): tokenId.sig
  const parts = token.split(".");
  if (parts.length === 2) {
    const [tokenId, sig] = parts;
    if (!tokenId || !sig) return null;
    const expected = signTokenId(secret, tokenId);
    if (!constantTimeEqual(sig, expected)) return null;

    const raw = await redis.get(tokenKey(tokenId));
    if (!raw) return null;
    try {
      const payload = JSON.parse(raw) as AdTokenClaims;
      if (payload?.v !== 1) return null;
      if (typeof payload.exp !== "number" || Date.now() / 1000 > payload.exp) return null;
      if (typeof payload.targetUrl !== "string") return null;
      return payload;
    } catch {
      return null;
    }
  }

  // v1 (legacy): JWT-like header.payload.sig (still accepted for backwards compatibility)
  if (parts.length === 3) return verifyLegacyJwtAdToken(secret, token);
  return null;
}

function base64urlEncode(input: string | Uint8Array): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : Buffer.from(input);
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64urlDecodeToString(input: string): string {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/") + pad;
  return Buffer.from(normalized, "base64").toString("utf8");
}

function hmacSha256(secret: string, data: string): Uint8Array {
  return crypto.createHmac("sha256", secret).update(data).digest();
}

function verifyLegacyJwtAdToken(secret: string, token: string): AdTokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) return null;

  const signingInput = `${headerPart}.${payloadPart}`;
  const expected = base64urlEncode(hmacSha256(secret, signingInput));
  if (signaturePart.length !== expected.length) return null;
  const ok = crypto.timingSafeEqual(Buffer.from(signaturePart), Buffer.from(expected));
  if (!ok) return null;

  try {
    const payloadJson = base64urlDecodeToString(payloadPart);
    const payload = JSON.parse(payloadJson) as AdTokenClaims;
    if (payload?.v !== 1) return null;
    if (typeof payload.exp !== "number" || Date.now() / 1000 > payload.exp) return null;
    if (typeof payload.targetUrl !== "string") return null;
    return payload;
  } catch {
    return null;
  }
}

export function signLegacyJwtAdToken(secret: string, claims: Omit<AdTokenClaims, "v">): string {
  const header: JwtHeader = { alg: "HS256", typ: "JWT" };
  const payload: AdTokenClaims = { v: 1, ...claims };

  const headerPart = base64urlEncode(JSON.stringify(header));
  const payloadPart = base64urlEncode(JSON.stringify(payload));
  const signingInput = `${headerPart}.${payloadPart}`;
  const signature = base64urlEncode(hmacSha256(secret, signingInput));
  return `${signingInput}.${signature}`;
}
