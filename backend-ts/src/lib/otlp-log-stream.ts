import {
  type Attributes,
  type Logger,
  type LogRecord,
  ROOT_CONTEXT,
  SeverityNumber,
  trace,
  TraceFlags,
} from "@opentelemetry/api";
import { Writable } from "node:stream";

/**
 * The `source` of lines about OpenTelemetry's own problems, such as a failed
 * export. They stay on the console and in the log file: sent over OTLP, a
 * failing log export would report itself on every retry.
 */
export const OTEL_DIAG_SOURCE = "opentelemetry";

// pino's numeric levels as OpenTelemetry severities.
const SEVERITY: Record<number, SeverityNumber> = {
  10: SeverityNumber.TRACE,
  20: SeverityNumber.DEBUG,
  30: SeverityNumber.INFO,
  40: SeverityNumber.WARN,
  50: SeverityNumber.ERROR,
  60: SeverityNumber.FATAL,
};

/**
 * Turns one of the logger's JSON lines into an OpenTelemetry log record: `msg`
 * becomes the body, the trace fields become the record's trace context, and
 * every other field becomes an attribute. `pid` and `hostname` are left out:
 * they're the same on every line, and the resource carries them once, as
 * process.pid and host.name.
 */
export function toLogRecord(line: Record<string, unknown>): LogRecord {
  const {
    time,
    level,
    label,
    msg,
    pid: _pid,
    hostname: _hostname,
    trace_id: traceId,
    span_id: spanId,
    trace_flags: traceFlags,
    ...attributes
  } = line;
  const spanContext =
    typeof traceId === "string" && typeof spanId === "string"
      ? {
          traceId,
          spanId,
          traceFlags:
            typeof traceFlags === "string"
              ? Number.parseInt(traceFlags, 16)
              : TraceFlags.NONE,
        }
      : null;
  return {
    timestamp: typeof time === "number" ? new Date(time) : undefined,
    severityNumber: typeof level === "number" ? SEVERITY[level] : undefined,
    severityText: typeof label === "string" ? label : undefined,
    body: typeof msg === "string" ? msg : undefined,
    // Values parsed from JSON are all valid attribute values.
    attributes: attributes as Attributes,
    // A line without trace fields was logged outside any span.
    context: spanContext
      ? trace.setSpanContext(ROOT_CONTEXT, spanContext)
      : ROOT_CONTEXT,
  };
}

/**
 * Emits each JSON line written to it as a log record, except OpenTelemetry's
 * own diagnostics (see OTEL_DIAG_SOURCE). It receives the lines after
 * redaction and, when LOG_SCRUB_SENSITIVE is on, the error scrub, so records
 * carry nothing the console and log file leave out.
 */
export class OtlpLogStream extends Writable {
  readonly #otelLogger: Logger;

  constructor(otelLogger: Logger) {
    super();
    this.#otelLogger = otelLogger;
  }

  override _write(
    chunk: Buffer,
    _enc: BufferEncoding,
    done: (error?: Error | null) => void
  ) {
    let line: Record<string, unknown> | null = null;
    try {
      line = JSON.parse(chunk.toString()) as Record<string, unknown>;
    } catch {
      // Not a JSON line, so not a record. The console and file still have it.
    }
    if (line && line.source !== OTEL_DIAG_SOURCE) {
      this.#otelLogger.emit(toLogRecord(line));
    }
    done();
  }
}
