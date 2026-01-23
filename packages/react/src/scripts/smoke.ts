import React from "react";
import { renderToString } from "react-dom/server";
import type { BazaarContent } from "@ai-ads-engine/contracts";
import { SearchAdsCarouselView } from "../SearchAdsCarousel.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function render(bazaarContent: BazaarContent | null): string {
  return renderToString(
    React.createElement(SearchAdsCarouselView, {
      bazaarContent,
      adUnitId: "search_carousel_1",
      requestId: "req_smoke",
      client: { platform: "server", sdkVersion: "react-smoke" },
      redirectBaseUrl: "http://localhost:8787",
    }),
  );
}

// No-fill debug: should render nothing.
const noFill = render({
  ads_content: null,
  __debug_info: {
    type: "AdsDecisionDebug",
    data: { noFillReason: "policy_blocked_query" },
  },
});
assert(noFill === "", `expected empty HTML for no-fill, got: ${noFill}`);

// Filled carousel: should render basic content.
const filled = render({
  ads_content: {
    type: "SearchAdsCarousel",
    adsRequestId: "adsreq_1",
    preamble: "Sponsored",
    ads: [
      {
        adInstanceId: "adinst_1",
        creativeId: "creative_1",
        advertiserId: "adv_1",
        title: "Stub Laptop — built for devs",
        body: "Fast, light, battery all day.",
        target: { type: "Url", value: "https://example.com" },
        adDataToken: "tok_1.sig_1",
      },
    ],
  },
});
assert(filled.includes("Sponsored"), "expected Sponsored preamble in HTML");
assert(filled.includes("Stub Laptop"), "expected ad title in HTML");

console.log("[react] smoke ok");

