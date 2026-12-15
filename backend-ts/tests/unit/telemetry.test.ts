import { initConfig } from "#src/config.js";
import { OtlpLogStream } from "#src/lib/otlp-log-stream.js";
import { initTelemetry, shutdownTelemetry } from "#src/lib/telemetry.js";
import {
  context,
  diag,
  isSpanContextValid,
  metrics,
  propagation,
  ROOT_CONTEXT,
  trace,
} from "@opentelemetry/api";
import {
  MeterProvider,
  type ResourceMetrics,
} from "@opentelemetry/sdk-metrics";
import type { ReadableSpan } from "@opentelemetry/sdk-trace";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const { mocks, FakeExporter } = vi.hoisted(() => {
  const mocks = {
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    sendLogLinesTo: vi.fn(),
    exporters: [] as {
      signal: string;
      url: string;
      headers?: Record<string, string>;
    }[],
    exported: [] as { signal: string; items: unknown }[],
    exporterShutdown: vi.fn(() => Promise.resolve()),
  };
  // Records which exporters initTelemetry built, and with what.
  const FakeExporter = (signal: string) =>
    class {
      constructor({
        url,
        headers,
      }: {
        url: string;
        headers?: Record<string, string>;
      }) {
        mocks.exporters.push({ signal, url, headers });
      }
      export(items: unknown, done: (result: { code: number }) => void) {
        mocks.exported.push({ signal, items });
        done({ code: 0 });
      }
      forceFlush() {
        return Promise.resolve();
      }
      shutdown() {
        return mocks.exporterShutdown();
      }
    };
  return { mocks, FakeExporter };
});

vi.mock("#src/lib/logger.js", () => ({
  logger: mocks.logger,
  sendLogLinesTo: mocks.sendLogLinesTo,
}));

vi.mock("@opentelemetry/exporter-trace-otlp-http", () => ({
  OTLPTraceExporter: FakeExporter("traces"),
}));

vi.mock("@opentelemetry/exporter-logs-otlp-http", () => ({
  OTLPLogExporter: FakeExporter("logs"),
}));

vi.mock("@opentelemetry/exporter-metrics-otlp-http", () => ({
  OTLPMetricExporter: FakeExporter("metrics"),
}));

let tempDir: string | null = null;

function configWith(lines = "", environment = "test") {
  tempDir = mkdtempSync(join(tmpdir(), "raven-telemetry-"));
  const configPath = join(tempDir, "raven.toml");
  writeFileSync(
    configPath,
    `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "${environment}"
${lines}
`
  );
  initConfig(configPath);
}

afterEach(async () => {
  await shutdownTelemetry(100);
  trace.disable();
  context.disable();
  propagation.disable();
  metrics.disable();
  diag.disable();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  mocks.exporters.length = 0;
  mocks.exported.length = 0;
  mocks.exporterShutdown.mockImplementation(() => Promise.resolve());
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

describe("initTelemetry", () => {
  it("records spans that stay active across awaits, without exporting anything", async () => {
    vi.stubEnv("OTLP_ENDPOINT", "");
    configWith();
    initTelemetry();

    await trace.getTracer("test").startActiveSpan("outer", async (span) => {
      expect(isSpanContextValid(span.spanContext())).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 1));
      expect(trace.getActiveSpan()).toBe(span);
      span.end();
    });

    expect(mocks.exporters).toEqual([]);
    expect(mocks.sendLogLinesTo).not.toHaveBeenCalled();
    expect(mocks.logger.info).toHaveBeenCalledWith(
      { exportOrigin: null, signals: [] },
      "Telemetry configured"
    );
  });

  it("sends each signal to its path under the endpoint, and logs only its origin", () => {
    configWith(`OTLP_ENDPOINT = "https://user:secret@otel.example.com"`); // trufflehog:ignore
    initTelemetry();

    expect(mocks.exporters.map(({ signal, url }) => ({ signal, url }))).toEqual(
      [
        {
          signal: "traces",
          url: "https://user:secret@otel.example.com/v1/traces", // trufflehog:ignore
        },
        { signal: "logs", url: "https://user:secret@otel.example.com/v1/logs" }, // trufflehog:ignore
        {
          signal: "metrics",
          url: "https://user:secret@otel.example.com/v1/metrics", // trufflehog:ignore
        },
      ]
    );
    expect(mocks.sendLogLinesTo).toHaveBeenCalledWith(
      expect.any(OtlpLogStream)
    );
    expect(mocks.logger.info).toHaveBeenCalledWith(
      {
        exportOrigin: "https://otel.example.com",
        signals: ["traces", "logs", "metrics"],
      },
      "Telemetry configured"
    );
  });

  it("names the host and process once, on the resource", async () => {
    configWith(`OTLP_ENDPOINT = "http://collector:4318"`);
    initTelemetry();
    trace.getTracer("test").startSpan("GET /items").end();
    await shutdownTelemetry(1000);

    const [spans] = mocks.exported
      .filter(({ signal }) => signal === "traces")
      .map(({ items }) => items as ReadableSpan[]);
    expect(spans?.[0]?.resource.attributes).toMatchObject({
      "service.name": "raven-backend",
      "host.name": hostname(),
      "process.pid": process.pid,
    });
  });

  it("sends the configured headers with each export", () => {
    configWith(`
OTLP_ENDPOINT = "http://openobserve:5080/api/default"
OTLP_HEADERS = "Authorization=Basic YWRtaW46cGFzcw=="
`);
    initTelemetry();

    expect(mocks.exporters.map(({ headers }) => headers)).toEqual([
      { Authorization: "Basic YWRtaW46cGFzcw==" },
      { Authorization: "Basic YWRtaW46cGFzcw==" },
      { Authorization: "Basic YWRtaW46cGFzcw==" },
    ]);
  });

  it("sends only the signals in OTLP_SIGNALS", () => {
    configWith(`
OTLP_ENDPOINT = "http://collector:4318"
OTLP_SIGNALS = ["traces"]
`);
    initTelemetry();

    expect(mocks.exporters.map(({ signal }) => signal)).toEqual(["traces"]);
    expect(mocks.sendLogLinesTo).not.toHaveBeenCalled();
    expect(metrics.getMeterProvider()).not.toBeInstanceOf(MeterProvider);
  });

  it("registers a global meter provider whose metrics are flushed on shutdown", async () => {
    configWith(`
OTLP_ENDPOINT = "http://collector:4318"
OTLP_SIGNALS = ["metrics"]
`);
    initTelemetry();
    metrics.getMeter("test").createCounter("raven.test.count").add(1);
    await shutdownTelemetry(1000);

    const names = mocks.exported
      .filter(({ signal }) => signal === "metrics")
      .flatMap(({ items }) =>
        (items as ResourceMetrics).scopeMetrics.flatMap((scope) =>
          scope.metrics.map((metric) => metric.descriptor.name)
        )
      );
    expect(names).toContain("raven.test.count");
  });

  it("still records spans when only logs are sent, so log lines keep trace IDs", () => {
    configWith(`
OTLP_ENDPOINT = "http://collector:4318"
OTLP_SIGNALS = ["logs"]
`);
    initTelemetry();

    expect(mocks.exporters.map(({ signal }) => signal)).toEqual(["logs"]);
    trace.getTracer("test").startActiveSpan("request", (span) => {
      expect(isSpanContextValid(span.spanContext())).toBe(true);
      span.end();
    });
  });

  it("registers no propagator, so incoming trace context is ignored", () => {
    configWith();
    initTelemetry();

    const extracted = propagation.extract(ROOT_CONTEXT, {
      traceparent: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01",
    });
    expect(trace.getSpanContext(extracted)).toBeUndefined();
  });

  it("logs OpenTelemetry's warnings and errors, marked to stay off OTLP", () => {
    configWith(`OTLP_ENDPOINT = "http://collector:4318"`);
    initTelemetry();
    const err = new Error("connect ECONNREFUSED");

    diag.error("Export failed", err, { attempt: 3 });
    diag.warn("Dropped 12 spans");
    diag.info("Exporter started");

    expect(mocks.logger.error).toHaveBeenCalledWith(
      { source: "opentelemetry", err, details: [{ attempt: 3 }] },
      "Export failed"
    );
    expect(mocks.logger.warn).toHaveBeenCalledWith(
      { source: "opentelemetry" },
      "Dropped 12 spans"
    );
    // Only "Telemetry configured": diagnostics below warn are dropped.
    expect(mocks.logger.info).toHaveBeenCalledTimes(1);
  });

  it("does nothing when called again", () => {
    configWith(`OTLP_ENDPOINT = "http://collector:4318"`);
    initTelemetry();
    initTelemetry();

    expect(mocks.exporters).toHaveLength(3);
    expect(mocks.logger.info).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["staging", "", "Failed query: select ?"],
    [
      "staging",
      "LOG_SCRUB_SENSITIVE = false",
      "Failed query: select ?\nparams: tok-4f9a",
    ],
  ])(
    "exports a failed query's span in %s with %j as %j",
    async (environment, lines, sent) => {
      configWith(
        `OTLP_ENDPOINT = "http://collector:4318"\n${lines}`,
        environment
      );
      initTelemetry();
      const span = trace.getTracer("test").startSpan("GET /items");
      span.recordException(
        new Error("Failed query: select ?\nparams: tok-4f9a")
      );
      span.end();
      await shutdownTelemetry(1000);

      const [spans] = mocks.exported
        .filter(({ signal }) => signal === "traces")
        .map(({ items }) => items as ReadableSpan[]);
      expect(spans?.[0]?.events[0]?.attributes).toMatchObject({
        "exception.message": sent,
      });
    }
  );
});

describe("shutdownTelemetry", () => {
  it("stops sending log lines before flushing", async () => {
    configWith(`OTLP_ENDPOINT = "http://collector:4318"`);
    initTelemetry();

    await shutdownTelemetry(100);

    expect(mocks.sendLogLinesTo).toHaveBeenLastCalledWith(null);
    expect(mocks.exporterShutdown).toHaveBeenCalledTimes(3);
  });

  it("gives up after its timeout when an exporter hangs", async () => {
    configWith(`OTLP_ENDPOINT = "http://collector:4318"`);
    initTelemetry();
    mocks.exporterShutdown.mockImplementation(() => new Promise(() => {}));

    const started = Date.now();
    await shutdownTelemetry(50);

    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("does nothing before initTelemetry", async () => {
    await expect(shutdownTelemetry(50)).resolves.toBeUndefined();
  });
});
