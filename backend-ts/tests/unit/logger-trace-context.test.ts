import { logger, traceContextMixin } from "#src/lib/logger.js";
import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { TracerProvider } from "@opentelemetry/sdk-trace";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { captureLogLines } from "./helpers/capture-log-lines.js";

beforeAll(() => {
  context.setGlobalContextManager(
    new AsyncLocalStorageContextManager().enable()
  );
  trace.setGlobalTracerProvider(new TracerProvider());
});

afterAll(() => {
  trace.disable();
  context.disable();
});

const logged = captureLogLines();
const tracer = () => trace.getTracer("test");
const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("traceContextMixin", () => {
  it("adds nothing outside a span", () => {
    expect(traceContextMixin()).toEqual({});
  });

  it("adds the active span's IDs, and keeps them after an await", async () => {
    await tracer().startActiveSpan("request", async (span) => {
      const { traceId, spanId } = span.spanContext();
      const expected = {
        trace_id: traceId,
        span_id: spanId,
        trace_flags: "01",
      };
      expect(traceContextMixin()).toEqual(expected);
      await tick();
      expect(traceContextMixin()).toEqual(expected);
      span.end();
    });
  });

  it("gives concurrent spans their own IDs", async () => {
    const seen = await Promise.all(
      ["first", "second"].map((name) =>
        tracer().startActiveSpan(name, async (span) => {
          await tick();
          const fields = traceContextMixin();
          span.end();
          return { fields, traceId: span.spanContext().traceId };
        })
      )
    );

    for (const { fields, traceId } of seen) {
      expect(fields.trace_id).toBe(traceId);
    }
    expect(seen[0]?.traceId).not.toBe(seen[1]?.traceId);
  });
});

describe("logger", () => {
  it("writes the trace fields on lines logged inside a span", () => {
    logged.length = 0;
    let traceId = "";
    tracer().startActiveSpan("request", (span) => {
      traceId = span.spanContext().traceId;
      logger.info("inside a span");
      span.end();
    });
    logger.info("outside a span");

    const inside = logged.find((line) => line.msg === "inside a span");
    const outside = logged.find((line) => line.msg === "outside a span");
    expect(inside).toMatchObject({ trace_id: traceId, trace_flags: "01" });
    expect(inside?.span_id).toMatch(/^[0-9a-f]{16}$/);
    expect(outside).toBeDefined();
    expect(outside).not.toHaveProperty("trace_id");
  });
});
