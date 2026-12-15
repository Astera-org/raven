import { logger, sendLogLinesTo } from "#src/lib/logger.js";
import {
  OTEL_DIAG_SOURCE,
  OtlpLogStream,
  toLogRecord,
} from "#src/lib/otlp-log-stream.js";
import {
  context,
  type Logger,
  ROOT_CONTEXT,
  SeverityNumber,
  trace,
} from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from "@opentelemetry/sdk-logs";
import { TracerProvider } from "@opentelemetry/sdk-trace";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { captureLogLines } from "./helpers/capture-log-lines.js";

// Keeps the console's copy of each line out of the test output.
captureLogLines();

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe("toLogRecord", () => {
  it("makes msg the body, the trace fields the context, and the rest attributes, leaving out pid and hostname", () => {
    const record = toLogRecord({
      label: "error",
      level: 50,
      time: 1796758141209,
      pid: 29,
      hostname: "api-1",
      trace_id: "4bf92f3577b34da6a3ce929d0e0e4736",
      span_id: "00f067aa0ba902b7",
      trace_flags: "01",
      userId: "01JF6Q4ZAR0000000000000001",
      err: { type: "Error", message: "boom", stack: "Error: boom" },
      msg: "Failed to download media",
    });

    expect(record).toMatchObject({
      timestamp: new Date(1796758141209),
      severityNumber: SeverityNumber.ERROR,
      severityText: "error",
      body: "Failed to download media",
    });
    expect(record.attributes).toEqual({
      userId: "01JF6Q4ZAR0000000000000001",
      err: { type: "Error", message: "boom", stack: "Error: boom" },
    });
    expect(trace.getSpanContext(record.context ?? ROOT_CONTEXT)).toEqual({
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      spanId: "00f067aa0ba902b7",
      traceFlags: 1,
    });
  });

  it("gives a line logged outside a span no trace context", () => {
    const record = toLogRecord({
      label: "info",
      level: 30,
      time: 1796758141209,
      msg: "Starting Raven backend",
    });

    expect(record.context).toBe(ROOT_CONTEXT);
  });
});

describe("OtlpLogStream", () => {
  it("emits each JSON line written to it, and skips anything else", async () => {
    const emit = vi.fn();
    const stream = new OtlpLogStream({ emit } as unknown as Logger);

    stream.write('{"label":"info","level":30,"time":1,"msg":"hello"}\n');
    stream.write("not json\n");
    await tick();

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0]?.[0]).toMatchObject({ body: "hello" });
  });

  it("skips OpenTelemetry's own diagnostics, so a failing export can't report itself", async () => {
    const emit = vi.fn();
    const stream = new OtlpLogStream({ emit } as unknown as Logger);

    stream.write(
      JSON.stringify({
        level: 50,
        source: OTEL_DIAG_SOURCE,
        msg: "Export failed",
      }) + "\n"
    );
    await tick();

    expect(emit).not.toHaveBeenCalled();
  });
});

describe("the logger, sending lines to OtlpLogStream", () => {
  const exporter = new InMemoryLogRecordExporter();
  const provider = new LoggerProvider({
    processors: [new SimpleLogRecordProcessor({ exporter })],
  });

  beforeAll(() => {
    context.setGlobalContextManager(
      new AsyncLocalStorageContextManager().enable()
    );
    trace.setGlobalTracerProvider(new TracerProvider());
    sendLogLinesTo(new OtlpLogStream(provider.getLogger("test")));
  });

  afterAll(async () => {
    sendLogLinesTo(null);
    await provider.shutdown();
    trace.disable();
    context.disable();
  });

  it("sends records with the request's trace context and without redacted values", async () => {
    exporter.reset();
    let traceId = "";
    trace.getTracer("test").startActiveSpan("request", (span) => {
      traceId = span.spanContext().traceId;
      logger.info({ password: "hunter2" }, "Signed in");
      span.end();
    });
    await provider.forceFlush();

    const records = exporter.getFinishedLogRecords();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      body: "Signed in",
      severityText: "info",
      spanContext: { traceId },
      attributes: { password: "[redacted]" },
    });
  });

  it("sends nothing below the log level, like the console", async () => {
    exporter.reset();
    logger.debug("Too quiet for info");
    await provider.forceFlush();

    expect(exporter.getFinishedLogRecords()).toHaveLength(0);
  });
});
