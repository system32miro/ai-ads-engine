type Labels = Record<string, string>;

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, '\\"');
}

function renderLabelSet(labels: Labels): string {
  const keys = Object.keys(labels).sort();
  if (keys.length === 0) return "";
  const parts = keys.map((k) => `${k}="${escapeLabelValue(labels[k] ?? "")}"`);
  return `{${parts.join(",")}}`;
}

type Series = {
  labels: Labels;
  value: number;
};

export class CounterMetric {
  readonly name: string;
  readonly help: string;
  readonly type = "counter";
  private readonly labelNames: readonly string[];
  private readonly series = new Map<string, Series>();

  constructor(opts: { name: string; help: string; labelNames?: readonly string[] }) {
    this.name = opts.name;
    this.help = opts.help;
    this.labelNames = opts.labelNames ?? [];
  }

  inc(labels: Labels = {}, value = 1): void {
    const normalized: Labels = {};
    for (const n of this.labelNames) normalized[n] = labels[n] ?? "unknown";
    const key = this.labelNames.map((n) => `${n}=${normalized[n] ?? ""}`).join("\u001f");

    const existing = this.series.get(key);
    if (existing) {
      existing.value += value;
      return;
    }
    this.series.set(key, { labels: normalized, value });
  }

  render(): string {
    let out = `# HELP ${this.name} ${this.help}\n# TYPE ${this.name} ${this.type}\n`;
    if (this.series.size === 0) {
      out += `${this.name} 0\n`;
      return out;
    }
    for (const s of this.series.values()) {
      out += `${this.name}${renderLabelSet(s.labels)} ${s.value}\n`;
    }
    return out;
  }
}

export type GatewayMetrics = {
  httpRequestsTotal: CounterMetric;
  gatewayAdsInjectedTotal: CounterMetric;
  gatewayAdsInjectionSkippedTotal: CounterMetric;
  gatewayAdsInjectionMissTotal: CounterMetric;
  gatewayAdsInjectionTimeoutTotal: CounterMetric;
  render: () => string;
};

export function createGatewayMetrics(): GatewayMetrics {
  const httpRequestsTotal = new CounterMetric({
    name: "http_requests_total",
    help: "Total HTTP requests served by this instance",
    labelNames: ["method", "route", "status_code"],
  });

  const gatewayAdsInjectedTotal = new CounterMetric({
    name: "gateway_ads_injected_total",
    help: "Total chat responses with bazaar_content attached",
    labelNames: ["mode"],
  });

  const gatewayAdsInjectionSkippedTotal = new CounterMetric({
    name: "gateway_ads_injection_skipped_total",
    help: "Total chat requests where ads injection was skipped",
    labelNames: ["mode", "reason"],
  });

  const gatewayAdsInjectionMissTotal = new CounterMetric({
    name: "gateway_ads_injection_miss_total",
    help: "Total eligible chat requests where ads injection returned null (no-fill or fetch failure)",
    labelNames: ["mode"],
  });

  const gatewayAdsInjectionTimeoutTotal = new CounterMetric({
    name: "gateway_ads_injection_timeout_total",
    help: "Total stream responses where bazaar_content injection timed out",
    labelNames: ["mode"],
  });

  function render(): string {
    return [
      httpRequestsTotal.render(),
      gatewayAdsInjectedTotal.render(),
      gatewayAdsInjectionSkippedTotal.render(),
      gatewayAdsInjectionMissTotal.render(),
      gatewayAdsInjectionTimeoutTotal.render(),
    ].join("\n");
  }

  return {
    httpRequestsTotal,
    gatewayAdsInjectedTotal,
    gatewayAdsInjectionSkippedTotal,
    gatewayAdsInjectionMissTotal,
    gatewayAdsInjectionTimeoutTotal,
    render,
  };
}

