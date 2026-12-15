import { initConfig } from "#src/config.js";
import { requestSpan } from "#src/lib/middleware/request-tracing.js";
import { initTelemetry, shutdownTelemetry } from "#src/lib/telemetry.js";
import { context, metrics, trace } from "@opentelemetry/api";
import type { ResourceMetrics } from "@opentelemetry/sdk-metrics";
import { Hono } from "hono";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const exported = vi.hoisted(() => [] as ResourceMetrics[]);

vi.mock("#src/lib/logger.js", () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
  sendLogLinesTo: vi.fn(),
}));

vi.mock("@opentelemetry/exporter-metrics-otlp-http", () => ({
  OTLPMetricExporter: class {
    export(items: ResourceMetrics, done: (result: { code: number }) => void) {
      exported.push(items);
      done({ code: 0 });
    }
    forceFlush() {
      return Promise.resolve();
    }
    shutdown() {
      return Promise.resolve();
    }
  },
}));

const tempDir = mkdtempSync(join(tmpdir(), "raven-request-metrics-"));

beforeAll(() => {
  const configPath = join(tempDir, "raven.toml");
  writeFileSync(
    configPath,
    `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "test"
OTLP_ENDPOINT = "http://collector:4318"
OTLP_SIGNALS = ["metrics"]
`
  );
  initConfig(configPath);
  // Before the middleware is created, as in main(): @hono/otel takes its meter
  // then.
  initTelemetry();
});

afterAll(async () => {
  await shutdownTelemetry(100);
  metrics.disable();
  trace.disable();
  context.disable();
  rmSync(tempDir, { recursive: true, force: true });
});

describe("request metrics", () => {
  it("record each request's duration under its route, without empty service attributes", async () => {
    const app = new Hono()
      .use(requestSpan())
      .get("/orgs/:id", (c) => c.text("ok"));

    await app.request("/orgs/01JF6Q4ZAR0000000000000001?tab=members");
    await shutdownTelemetry(1000);

    const attributes = exported
      .flatMap((resource) => resource.scopeMetrics)
      .flatMap((scope) => scope.metrics)
      .filter(
        (metric) => metric.descriptor.name === "http.server.request.duration"
      )
      .flatMap((metric) => metric.dataPoints.map((point) => point.attributes));
    expect(attributes).toStrictEqual([
      {
        "http.request.method": "GET",
        "http.route": "/orgs/:id",
        "http.response.status_code": 200,
      },
    ]);
  });
});
