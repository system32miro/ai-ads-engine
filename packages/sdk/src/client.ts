import type {
  AdEvent,
  DecideAdsRequest,
  DecideAdsResponse,
  IngestEventsRequest,
  IngestEventsResponse,
} from "@ai-ads-engine/contracts";
import {
  AdEventSchema,
  DecideAdsRequestSchema,
  DecideAdsResponseSchema,
  IngestEventsRequestSchema,
  IngestEventsResponseSchema,
} from "@ai-ads-engine/contracts";

export type AdsEventQueueOptions = {
  enabled?: boolean;
  maxBatchSize?: number;
  maxQueueSize?: number;
  flushIntervalMs?: number;
  requestTimeoutMs?: number;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  maxRetryDelayMs?: number;
  onError?: (err: unknown) => void;
};

export type AdsClientOptions = {
  baseUrl: string;
  publisherApiKey?: string;
  fetchImpl?: typeof fetch;
  events?: AdsEventQueueOptions;
};

type FlushOptions = {
  keepalive?: boolean;
};

export class AdsClient {
  private readonly baseUrl: string;
  private readonly publisherApiKey?: string;
  private readonly fetchImpl: typeof fetch;

  private readonly eventsCfg: Required<
    Pick<
      AdsEventQueueOptions,
      | "enabled"
      | "maxBatchSize"
      | "maxQueueSize"
      | "flushIntervalMs"
      | "requestTimeoutMs"
      | "maxRetries"
      | "baseRetryDelayMs"
      | "maxRetryDelayMs"
      | "onError"
    >
  >;

  private readonly eventQueue: AdEvent[] = [];
  private flushInFlight = false;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempts = 0;
  private unloadHandlersInstalled = false;
  private pagehideHandler: ((event: PageTransitionEvent) => void) | null = null;
  private visibilityHandler: (() => void) | null = null;

  constructor(options: AdsClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.publisherApiKey = options.publisherApiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;

    const onError = options.events?.onError ?? (() => undefined);
    this.eventsCfg = {
      enabled: options.events?.enabled ?? false,
      maxBatchSize: Math.min(100, Math.max(1, options.events?.maxBatchSize ?? 20)),
      maxQueueSize: Math.min(10_000, Math.max(1, options.events?.maxQueueSize ?? 500)),
      flushIntervalMs: Math.min(60_000, Math.max(250, options.events?.flushIntervalMs ?? 2_000)),
      requestTimeoutMs: Math.min(30_000, Math.max(250, options.events?.requestTimeoutMs ?? 5_000)),
      maxRetries: Math.min(10, Math.max(0, options.events?.maxRetries ?? 5)),
      baseRetryDelayMs: Math.min(30_000, Math.max(100, options.events?.baseRetryDelayMs ?? 250)),
      maxRetryDelayMs: Math.min(120_000, Math.max(250, options.events?.maxRetryDelayMs ?? 10_000)),
      onError,
    };

    if (this.eventsCfg.enabled) this.start();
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

  trackEvent(event: AdEvent): void {
    if (!this.eventsCfg.enabled) throw new Error("AdsClient event queue is disabled (set events.enabled=true)");
    const parsed = AdEventSchema.parse(event);
    this.enqueue(parsed);
  }

  trackEvents(events: AdEvent[]): void {
    if (!this.eventsCfg.enabled) throw new Error("AdsClient event queue is disabled (set events.enabled=true)");
    for (const e of events) this.enqueue(AdEventSchema.parse(e));
  }

  start(): void {
    if (!this.eventsCfg.enabled) return;
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => {
      void this.flush().catch((err) => this.eventsCfg.onError(err));
    }, this.eventsCfg.flushIntervalMs);
    this.installUnloadFlushHandlers();
  }

  stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.removeUnloadFlushHandlers();
  }

  async flush(options: FlushOptions = {}): Promise<void> {
    if (!this.eventsCfg.enabled) return;
    if (this.flushInFlight) return;
    if (this.eventQueue.length === 0) return;

    this.flushInFlight = true;
    try {
      while (this.eventQueue.length > 0) {
        const batch = this.eventQueue.slice(0, this.eventsCfg.maxBatchSize);
        await this.sendBatch(batch, options);
        this.eventQueue.splice(0, batch.length);
        this.retryAttempts = 0;
      }
    } finally {
      this.flushInFlight = false;
    }
  }

  queueSize(): number {
    return this.eventQueue.length;
  }

  buildClickUrl(adDataToken: string): string {
    return `${this.baseUrl}/r/${encodeURIComponent(adDataToken)}`;
  }

  private enqueue(event: AdEvent): void {
    this.eventQueue.push(event);
    if (this.eventQueue.length > this.eventsCfg.maxQueueSize) {
      this.eventQueue.splice(0, this.eventQueue.length - this.eventsCfg.maxQueueSize);
    }
    if (this.eventQueue.length >= this.eventsCfg.maxBatchSize) {
      void this.flush().catch((err) => this.eventsCfg.onError(err));
    }
  }

  private async sendBatch(events: AdEvent[], options: FlushOptions): Promise<void> {
    const body = JSON.stringify({ events } satisfies IngestEventsRequest);
    const fetchImpl = this.fetchImpl;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId =
      controller && this.eventsCfg.requestTimeoutMs > 0
        ? setTimeout(() => controller.abort(), this.eventsCfg.requestTimeoutMs)
        : null;

    try {
      const res = await fetchImpl(`${this.baseUrl}/v1/ads/events`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.publisherApiKey ? { "x-publisher-api-key": this.publisherApiKey } : {}),
        },
        body,
        ...(options.keepalive ? { keepalive: true } : {}),
        ...(controller ? { signal: controller.signal } : {}),
      });

      if (res.ok) return;

      const retryAfterHeader = res.headers.get("retry-after");
      const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      const retryAfterMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : null;

      const text = await res.text().catch(() => "");
      const err = new Error(`ads.events failed: ${res.status} ${text}`);

      if (res.status === 429) {
        this.scheduleRetry(retryAfterMs ?? 0);
        throw err;
      }
      if (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) {
        this.scheduleRetry(0);
        throw err;
      }
      throw err;
    } catch (err) {
      if (this.retryTimer) throw err;
      this.scheduleRetry(0);
      throw err;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  private nextRetryDelayMs(): number {
    const attempt = Math.max(1, this.retryAttempts);
    const exp = this.eventsCfg.baseRetryDelayMs * 2 ** Math.max(0, attempt - 1);
    const capped = Math.min(this.eventsCfg.maxRetryDelayMs, exp);
    const jitter = 0.2 * capped * (Math.random() - 0.5) * 2;
    return Math.max(0, Math.round(capped + jitter));
  }

  private scheduleRetry(delayMs: number): void {
    if (this.retryTimer) return;
    if (this.retryAttempts >= this.eventsCfg.maxRetries) return;
    this.retryAttempts += 1;
    const delay = delayMs > 0 ? delayMs : this.nextRetryDelayMs();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flush().catch((err) => this.eventsCfg.onError(err));
    }, delay);
  }

  private installUnloadFlushHandlers(): void {
    if (this.unloadHandlersInstalled) return;
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const flushKeepalive = () => {
      void this.flush({ keepalive: true }).catch((err) => this.eventsCfg.onError(err));
    };

    this.pagehideHandler = () => flushKeepalive();
    this.visibilityHandler = () => {
      if (document.visibilityState === "hidden") flushKeepalive();
    };

    window.addEventListener("pagehide", this.pagehideHandler);
    document.addEventListener("visibilitychange", this.visibilityHandler);

    this.unloadHandlersInstalled = true;
  }

  private removeUnloadFlushHandlers(): void {
    if (!this.unloadHandlersInstalled) return;
    if (typeof window === "undefined" || typeof document === "undefined") return;

    if (this.pagehideHandler) window.removeEventListener("pagehide", this.pagehideHandler);
    if (this.visibilityHandler) document.removeEventListener("visibilitychange", this.visibilityHandler);
    this.pagehideHandler = null;
    this.visibilityHandler = null;
    this.unloadHandlersInstalled = false;
  }
}
