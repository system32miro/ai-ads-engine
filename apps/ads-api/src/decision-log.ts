import type { DecideAdsRequest, DecideAdsResponse } from "@ai-ads-engine/contracts";
import type { DbPool } from "./db.js";
import type { DecideMeta } from "./decision.js";

export async function logDecision(
  db: DbPool,
  publisherId: string,
  input: DecideAdsRequest,
  output: DecideAdsResponse,
  meta: DecideMeta,
): Promise<void> {
  const returnedAds = meta.returnedAds;
  const adsRequestId = meta.adsRequestId;
  const trackingAllowed = input.user.consent ? input.user.consent.tracking === true : true;

  await db.query(
    `
      INSERT INTO ad_decisions (
        request_id,
        ads_request_id,
        publisher_id,
        stable_id_hash,
        tier,
        country,
        surface,
        query,
        ad_unit_id,
        returned_ads,
        no_fill_reason,
        decision_reason_codes,
        query_policy_allowed,
        query_policy_reason_codes
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14::jsonb)
    `,
    [
      input.requestId,
      adsRequestId,
      publisherId,
      trackingAllowed ? input.user.stableIdHash : null,
      input.user.tier,
      input.user.geo?.country ?? null,
      input.context.surface,
      input.context.query,
      input.placement.adUnitId,
      returnedAds,
      meta.noFillReason,
      meta.decisionReasonCodes ? JSON.stringify(meta.decisionReasonCodes) : null,
      meta.queryPolicy ? meta.queryPolicy.allowed : null,
      meta.queryPolicy ? JSON.stringify(meta.queryPolicy.reasonCodes) : null,
    ],
  );
}
