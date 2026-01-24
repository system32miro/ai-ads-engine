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

type HistogramSeries = {
  labels: Labels;
  buckets: number[];
  counts: number[]; // per bucket
  sum: number;
  count: number;
};

export class HistogramMetric {
  readonly name: string;
  readonly help: string;
  readonly type = "histogram";
  private readonly labelNames: readonly string[];
  private readonly buckets: readonly number[];
  private readonly series = new Map<string, HistogramSeries>();

  constructor(opts: { name: string; help: string; labelNames?: readonly string[]; buckets: readonly number[] }) {
    this.name = opts.name;
    this.help = opts.help;
    this.labelNames = opts.labelNames ?? [];
    this.buckets = [...opts.buckets].sort((a, b) => a - b);
  }

  observe(labels: Labels = {}, value: number): void {
    const normalized: Labels = {};
    for (const n of this.labelNames) normalized[n] = labels[n] ?? "unknown";
    const key = this.labelNames.map((n) => `${n}=${normalized[n] ?? ""}`).join("\u001f");

    const existing = this.series.get(key);
    const s =
      existing ??
      ({
        labels: normalized,
        buckets: [...this.buckets],
        counts: new Array(this.buckets.length).fill(0),
        sum: 0,
        count: 0,
      } satisfies HistogramSeries);

    s.sum += value;
    s.count += 1;
    for (let i = 0; i < s.buckets.length; i += 1) {
      if (value <= s.buckets[i]!) s.counts[i] += 1;
    }

    if (!existing) this.series.set(key, s);
  }

  render(): string {
    let out = `# HELP ${this.name} ${this.help}\n# TYPE ${this.name} ${this.type}\n`;
    if (this.series.size === 0) {
      out += `${this.name}_bucket{le=\"+Inf\"} 0\n${this.name}_sum 0\n${this.name}_count 0\n`;
      return out;
    }

    for (const s of this.series.values()) {
      let cumulative = 0;
      for (let i = 0; i < s.buckets.length; i += 1) {
        cumulative += s.counts[i] ?? 0;
        out += `${this.name}_bucket${renderLabelSet({ ...s.labels, le: String(s.buckets[i]!) })} ${cumulative}\n`;
      }
      out += `${this.name}_bucket${renderLabelSet({ ...s.labels, le: "+Inf" })} ${s.count}\n`;
      out += `${this.name}_sum${renderLabelSet(s.labels)} ${s.sum}\n`;
      out += `${this.name}_count${renderLabelSet(s.labels)} ${s.count}\n`;
    }

    return out;
  }
}

export type WorkerMetrics = {
  httpRequestsTotal: CounterMetric;
  offersSchedulerTicksTotal: CounterMetric;
  offersSchedulerLockTotal: CounterMetric;
  offersIngestRunsTotal: CounterMetric;
  offersIngestOffersTotal: CounterMetric;
  offersIngestDurationMs: HistogramMetric;
  render: () => string;
};

export function createWorkerMetrics(): WorkerMetrics {
  const httpRequestsTotal = new CounterMetric({
    name: "http_requests_total",
    help: "Total HTTP requests served by this instance",
    labelNames: ["method", "route", "status_code"],
  });

  const offersSchedulerTicksTotal = new CounterMetric({
    name: "offers_scheduler_ticks_total",
    help: "Total scheduler ticks",
    labelNames: ["result"],
  });

  const offersSchedulerLockTotal = new CounterMetric({
    name: "offers_scheduler_lock_total",
    help: "Lock acquisition attempts for the offers scheduler",
    labelNames: ["result"],
  });

  const offersIngestRunsTotal = new CounterMetric({
    name: "offers_ingest_runs_total",
    help: "Total offer source ingestion runs",
    labelNames: ["status", "scope"],
  });

  const offersIngestOffersTotal = new CounterMetric({
    name: "offers_ingest_offers_total",
    help: "Total offers ingested (from run responses)",
    labelNames: ["scope"],
  });

  const offersIngestDurationMs = new HistogramMetric({
    name: "offers_ingest_duration_ms",
    help: "Ingestion duration in milliseconds",
    labelNames: ["status", "scope"],
    buckets: [25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 30_000],
  });

  function render(): string {
    return [
      httpRequestsTotal.render(),
      offersSchedulerTicksTotal.render(),
      offersSchedulerLockTotal.render(),
      offersIngestRunsTotal.render(),
      offersIngestOffersTotal.render(),
      offersIngestDurationMs.render(),
    ].join("\n");
  }

  return {
    httpRequestsTotal,
    offersSchedulerTicksTotal,
    offersSchedulerLockTotal,
    offersIngestRunsTotal,
    offersIngestOffersTotal,
    offersIngestDurationMs,
    render,
  };
}
