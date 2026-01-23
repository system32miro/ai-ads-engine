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

export type AdsApiMetrics = {
  httpRequestsTotal: CounterMetric;
  adsDecisionsTotal: CounterMetric;
  adsReturnedAdsTotal: CounterMetric;
  adsNoFillTotal: CounterMetric;
  adsEventsAcceptedTotal: CounterMetric;
  adsRedirectClicksTotal: CounterMetric;
  render: () => string;
};

export function createAdsApiMetrics(): AdsApiMetrics {
  const httpRequestsTotal = new CounterMetric({
    name: "http_requests_total",
    help: "Total HTTP requests served by this instance",
    labelNames: ["method", "route", "status_code"],
  });

  const adsDecisionsTotal = new CounterMetric({
    name: "ads_decisions_total",
    help: "Total ad decisions",
    labelNames: ["filled", "surface", "tier", "ad_unit_id"],
  });

  const adsReturnedAdsTotal = new CounterMetric({
    name: "ads_returned_ads_total",
    help: "Total ads returned across all decisions",
    labelNames: ["surface", "tier", "ad_unit_id"],
  });

  const adsNoFillTotal = new CounterMetric({
    name: "ads_no_fill_total",
    help: "Total no-fill decisions by reason",
    labelNames: ["reason", "surface", "tier", "ad_unit_id"],
  });

  const adsEventsAcceptedTotal = new CounterMetric({
    name: "ads_events_accepted_total",
    help: "Total accepted ad events",
    labelNames: ["type"],
  });

  const adsRedirectClicksTotal = new CounterMetric({
    name: "ads_redirect_clicks_total",
    help: "Total /r/:token redirects (server-side click source-of-truth)",
    labelNames: ["ad_unit_id"],
  });

  function render(): string {
    return [
      httpRequestsTotal.render(),
      adsDecisionsTotal.render(),
      adsReturnedAdsTotal.render(),
      adsNoFillTotal.render(),
      adsEventsAcceptedTotal.render(),
      adsRedirectClicksTotal.render(),
    ].join("\n");
  }

  return {
    httpRequestsTotal,
    adsDecisionsTotal,
    adsReturnedAdsTotal,
    adsNoFillTotal,
    adsEventsAcceptedTotal,
    adsRedirectClicksTotal,
    render,
  };
}
