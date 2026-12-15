import { requestSpan } from "#src/lib/middleware/request-tracing.js";
import { ScrubbingSpanExporter } from "#src/lib/scrubbing-span-exporter.js";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import { DrizzleQueryError } from "drizzle-orm";
import { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const exported = new InMemorySpanExporter();
const SIGNED_URL = "https://bucket.example.com/a.png?X-Amz-Signature=sig-5c1e";
const QUERY = "insert into `users` (`email`, `token`) values (?, ?)";
const SECRETS = ["alice@real.example", "tok-4f9a", "sig-5c1e"];

function failedInsert() {
  return new DrizzleQueryError(
    QUERY,
    ["alice@real.example", "tok-4f9a"],
    new Error("Duplicate entry 'alice@real.example' for key 'users.email'")
  );
}

beforeAll(() => {
  trace.setGlobalTracerProvider(
    new TracerProvider({
      spanProcessors: [
        new SimpleSpanProcessor({
          exporter: new ScrubbingSpanExporter(exported),
        }),
      ],
    })
  );
});

afterAll(() => {
  trace.disable();
});

beforeEach(() => {
  exported.reset();
});

function onlySpan() {
  const spans = exported.getFinishedSpans();
  expect(spans).toHaveLength(1);
  return spans[0]!;
}

function exceptionOf(span: ReturnType<typeof onlySpan>) {
  return span.events.find((event) => event.name === "exception")?.attributes;
}

describe("ScrubbingSpanExporter", () => {
  it("removes a failed query's parameters from a failed request's span", async () => {
    const app = new Hono();
    app.use(requestSpan());
    app.get("/fail", () => {
      throw failedInsert();
    });
    app.onError((_, c) => c.text("Internal server error", 500));

    const res = await app.request("/fail");

    expect(res.status).toBe(500);
    const span = onlySpan();
    expect(JSON.stringify(span.events)).not.toMatch(/alice@real|tok-4f9a/);
    expect(span.status).toEqual({
      code: SpanStatusCode.ERROR,
      message: `Failed query: ${QUERY}`,
    });
    expect(exceptionOf(span)).toMatchObject({
      "exception.message": `Failed query: ${QUERY}`,
      "exception.stacktrace": expect.stringMatching(
        new RegExp(`^Error: Failed query: .*\\n {4}at `)
      ),
    });
  });

  it("removes query strings from a failed job's error", () => {
    // How pg-boss records an error thrown by a job handler.
    const err = new Error(`Failed to download ${SIGNED_URL} (HTTP 403).`);
    const span = trace.getTracer("test").startSpan("process media-import");
    span.recordException(err);
    span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
    span.end();

    const scrubbed = onlySpan();
    const message =
      "Failed to download https://bucket.example.com/a.png (HTTP 403).";
    expect(scrubbed.status.message).toBe(message);
    expect(exceptionOf(scrubbed)?.["exception.message"]).toBe(message);
    expect(JSON.stringify(scrubbed.events)).not.toContain("sig-5c1e");
  });

  it("scrubs an exception recorded as a string", () => {
    const span = trace.getTracer("test").startSpan("job");
    span.recordException(`Duplicate entry 'alice@real.example' for key 'x'`);
    span.end();

    expect(exceptionOf(onlySpan())?.["exception.message"]).toBe(
      "Duplicate entry '[redacted]' for key 'x'"
    );
  });

  it("keeps the rest of the span as it is", () => {
    const span = trace.getTracer("test").startSpan("GET /items", {
      attributes: { "http.route": "/items", "http.response.status_code": 200 },
    });
    span.addEvent("cache miss", { key: SIGNED_URL });
    span.end();

    const scrubbed = onlySpan();
    expect(scrubbed.name).toBe("GET /items");
    expect(scrubbed.spanContext()).toEqual(span.spanContext());
    expect(scrubbed.attributes).toEqual({
      "http.route": "/items",
      "http.response.status_code": 200,
    });
    expect(scrubbed.status).toEqual({ code: SpanStatusCode.UNSET });
    // Only exception events carry error text.
    expect(scrubbed.events[0]?.attributes).toEqual({ key: SIGNED_URL });
  });

  it("never exports the values, whatever the span recorded", async () => {
    const app = new Hono();
    app.use(requestSpan());
    app.get("/fail", () => {
      throw new Error(`Could not save ${SIGNED_URL}`, {
        cause: failedInsert(),
      });
    });
    app.onError((_, c) => c.text("Internal server error", 500));

    await app.request("/fail");

    const line = JSON.stringify({
      events: onlySpan().events,
      status: onlySpan().status,
    });
    for (const secret of SECRETS) expect(line).not.toContain(secret);
  });
});
