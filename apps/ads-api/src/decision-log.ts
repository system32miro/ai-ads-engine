import type { DecideAdsRequest, DecideAdsResponse } from "@ai-ads-engine/contracts";
import type { DbPool } from "./db.js";

export async function logDecision(
  db: DbPool,
  publisherId: string,
  input: DecideAdsRequest,
  output: DecideAdsResponse,
): Promise<void> {
  const returnedAds = output.bazaar_content?.ads_content.ads.length ?? 0;
  const adsRequestId = output.bazaar_content?.ads_content.adsRequestId ?? null;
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
        returned_ads
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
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
    ],
  );
}
