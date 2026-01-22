import crypto from "node:crypto";

export function utcDayKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export function secondsUntilUtcDayEnd(date: Date = new Date()): number {
  const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 0, 0);
  const deltaMs = end - date.getTime();
  return Math.max(1, Math.floor(deltaMs / 1000));
}

export function stableUserKey(stableIdHash: string): string {
  // The stableIdHash is already a hash in many integrations, but we normalize it anyway
  // so Redis keys are safe and fixed-length.
  return crypto.createHash("sha256").update(stableIdHash).digest("base64url").slice(0, 22);
}

export function freqCapImpressionKey(userKey: string, campaignId: string, day: string): string {
  return `ads:freqcap:imp:v1:${day}:${userKey}:${campaignId}`;
}

export function spentDayKey(campaignId: string, day: string): string {
  return `ads:spent:day:v1:${day}:${campaignId}`;
}

export function spentTotalKey(campaignId: string): string {
  return `ads:spent:total:v1:${campaignId}`;
}

export function microsPerImpressionFromCpm(cpmMicros: bigint): bigint {
  // CPM is cost per 1000 impressions.
  return cpmMicros / 1000n;
}

