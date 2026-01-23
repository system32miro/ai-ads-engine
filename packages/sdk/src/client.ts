import type {
  DecideAdsRequest,
  DecideAdsResponse,
  IngestEventsRequest,
  IngestEventsResponse,
} from "@ai-ads-engine/contracts";
import {
  DecideAdsRequestSchema,
  DecideAdsResponseSchema,
  IngestEventsRequestSchema,
  IngestEventsResponseSchema,
} from "@ai-ads-engine/contracts";

export type AdsClientOptions = {
  baseUrl: string;
  publisherApiKey?: string;
  fetchImpl?: typeof fetch;
};

export class AdsClient {
  private readonly baseUrl: string;
  private readonly publisherApiKey?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: AdsClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.publisherApiKey = options.publisherApiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async decide(input: DecideAdsRequest): Promise<DecideAdsResponse> {
    const parsed = DecideAdsRequestSchema.parse(input);
    // Avoid "Illegal invocation" in browsers by not calling `fetch` as a method.
    const fetchImpl = this.fetchImpl;
    const res = await fetchImpl(`${this.baseUrl}/v1/ads/decide`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(this.publisherApiKey ? { "x-publisher-api-key": this.publisherApiKey } : {}),
      },
      body: JSON.stringify(parsed),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`ads.decide failed: ${res.status} ${text}`);
    }
    const json = (await res.json()) as unknown;
    return DecideAdsResponseSchema.parse(json);
  }

  async ingestEvents(input: IngestEventsRequest): Promise<IngestEventsResponse> {
    const parsed = IngestEventsRequestSchema.parse(input);
    // Avoid "Illegal invocation" in browsers by not calling `fetch` as a method.
    const fetchImpl = this.fetchImpl;
    const res = await fetchImpl(`${this.baseUrl}/v1/ads/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(this.publisherApiKey ? { "x-publisher-api-key": this.publisherApiKey } : {}),
      },
      body: JSON.stringify(parsed),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`ads.events failed: ${res.status} ${text}`);
    }
    const json = (await res.json()) as unknown;
    return IngestEventsResponseSchema.parse(json);
  }

  buildClickUrl(adDataToken: string): string {
    return `${this.baseUrl}/r/${encodeURIComponent(adDataToken)}`;
  }
}
