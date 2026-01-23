import type { AdsApiConfig } from "./config.js";
import type { InventoryCreative } from "./inventory.js";

export type PolicyResult = {
  allowed: boolean;
  reasonCodes: string[];
};

function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/\.+$/, "");
}

function matchesDomainOrSubdomain(host: string, blocked: string): boolean {
  const h = normalizeHost(host);
  const b = normalizeHost(blocked);
  return h === b || h.endsWith(`.${b}`);
}

function containsBlockedKeyword(text: string, blocked: string[]): string | null {
  const q = text.toLowerCase();
  for (const k of blocked) {
    const kk = k.toLowerCase().trim();
    if (!kk) continue;
    if (q.includes(kk)) return kk;
  }
  return null;
}

export function evaluateQueryPolicy(config: AdsApiConfig, query: string, categories: string[] | undefined): PolicyResult {
  const reasonCodes: string[] = [];

  const blockedKw = containsBlockedKeyword(query, config.policyBlockedKeywords);
  if (blockedKw) reasonCodes.push(`blocked_keyword:${blockedKw}`);

  if (categories && categories.length) {
    for (const c of categories) {
      const cc = c.toLowerCase().trim();
      if (!cc) continue;
      if (config.policyBlockedCategories.includes(cc)) {
        reasonCodes.push(`blocked_category:${cc}`);
        break;
      }
    }
  }

  return { allowed: reasonCodes.length === 0, reasonCodes };
}

export function evaluateCreativePolicy(config: AdsApiConfig, creative: InventoryCreative): PolicyResult {
  const reasonCodes: string[] = [];

  if (config.policyRequireAdvertiserUrl) {
    if (!creative.advertiserUrl || !creative.advertiserUrl.trim().length) {
      reasonCodes.push("policy_missing_advertiser_url");
    }
  }

  try {
    const target = new URL(creative.targetUrl);
    const scheme = target.protocol.replace(/:$/, "");
    if (!config.policyAllowedTargetSchemes.includes(scheme)) {
      reasonCodes.push("policy_disallowed_target_scheme");
    }
    for (const d of config.policyBlockedDomains) {
      if (matchesDomainOrSubdomain(target.hostname, d)) {
        reasonCodes.push("policy_blocked_target_domain");
        break;
      }
    }
  } catch {
    reasonCodes.push("policy_invalid_target_url");
  }

  // Lightweight text checks (best-effort).
  const combined = `${creative.title} ${creative.body ?? ""} ${(creative.keywords ?? []).join(" ")}`.trim();
  const blocked = containsBlockedKeyword(combined, config.policyBlockedKeywords);
  if (blocked) reasonCodes.push("policy_blocked_creative_keyword");

  return { allowed: reasonCodes.length === 0, reasonCodes };
}
