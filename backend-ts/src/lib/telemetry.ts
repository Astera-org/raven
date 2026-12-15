import { getConfig, type OtlpSignal } from "#src/config.js";
import { logger, sendLogLinesTo } from "#src/lib/logger.js";
import { OTEL_DIAG_SOURCE, OtlpLogStream } from "#src/lib/otlp-log-stream.js";
import { ScrubbingSpanExporter } from "#src/lib/scrubbing-span-exporter.js";
import {
  context,
  diag,
  type DiagLogger,
  DiagLogLevel,
  metrics,
  trace,
} from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  BatchLogRecordProcessor,
  LoggerProvider,
} from "@opentelemetry/sdk-logs";
import {
  createDenyListAttributesProcessor,
  MeterProvider,
  PeriodicExportingMetricReader,
} from "@opentelemetry/sdk-metrics";
import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from "@opentelemetry/semantic-conventions";
import { hostname } from "node:os";

let tracerProvider: TracerProvider | null = null;
let loggerProvider: LoggerProvider | null = null;
let meterProvider: MeterProvider | null = null;

/** Log fields for a diagnostic's arguments: the first error under err. */
function diagFields(args: unknown[]): Record<string, unknown> {
  const err = args.find((arg) => arg instanceof Error);
  const details = args.filter((arg) => arg !== err);
  return {
    source: OTEL_DIAG_SOURCE,
    ...(err ? { err } : {}),
    ...(details.length > 0 ? { details } : {}),
  };
}

/**
 * Writes OpenTelemetry's warnings and errors, such as an export the collector
 * refused or couldn't be reached for, to the console and log file. Without
 * it the SDK drops them, and a misconfigured endpoint fails silently.
 */
const diagLogger: DiagLogger = {
  error: (message, ...args) => logger.error(diagFields(args), message),
  warn: (message, ...args) => logger.warn(diagFields(args), message),
  info: () => {},
  debug: () => {},
  verbose: () => {},
};

/**
 * Registers the global tracer provider and context manager, so request and job
 * spans stay active across awaits and libraries that use @opentelemetry/api
 * (pg-boss, better-auth) create spans.
 *
 * When OTLP_ENDPOINT is set, each signal in OTLP_SIGNALS is sent to its path
 * under it (/v1/traces, /v1/logs, /v1/metrics), with OTLP_HEADERS on each
 * request. Spans are recorded either way, so log lines still carry trace IDs.
 * Metrics come from libraries that record them once a global meter provider
 * is registered: request durations from @hono/otel and queue activity from
 * pg-boss. They're exported every 60 seconds.
 *
 * OpenTelemetry's own warnings and errors, such as failed exports, go to the
 * console and log file but not over OTLP.
 *
 * No global propagator is registered, so request spans ignore incoming
 * `traceparent` headers and callers can't choose a request's trace ID. Code
 * that needs one, such as pg-boss's job context, passes its own.
 */
export function initTelemetry(): void {
  if (tracerProvider) return;
  diag.setLogger(diagLogger, {
    logLevel: DiagLogLevel.WARN,
    suppressOverrideMessage: true,
  });
  const {
    LOG_SCRUB_SENSITIVE,
    OTLP_ENDPOINT,
    OTLP_HEADERS,
    OTLP_SERVICE_NAME,
    OTLP_SIGNALS,
  } = getConfig();
  const sends = (signal: OtlpSignal) =>
    OTLP_ENDPOINT !== "" && OTLP_SIGNALS.includes(signal);
  const exporterOptions = (signal: OtlpSignal) => ({
    url: `${OTLP_ENDPOINT}/v1/${signal}`,
    headers: OTLP_HEADERS,
  });
  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: OTLP_SERVICE_NAME,
    // Tell one instance from another. These names are still in
    // semantic-conventions' unstable set, so they're written out here.
    "host.name": hostname(),
    "process.pid": process.pid,
  });
  const sent: OtlpSignal[] = [];
  const spanExporter = () => {
    const exporter = new OTLPTraceExporter(exporterOptions("traces"));
    // Scrubbed exactly when the logs are, so the two never disagree.
    return LOG_SCRUB_SENSITIVE ? new ScrubbingSpanExporter(exporter) : exporter;
  };

  tracerProvider = new TracerProvider({
    resource,
    spanProcessors: sends("traces")
      ? [new BatchSpanProcessor({ exporter: spanExporter() })]
      : [],
  });
  if (sends("traces")) sent.push("traces");
  context.setGlobalContextManager(
    new AsyncLocalStorageContextManager().enable()
  );
  trace.setGlobalTracerProvider(tracerProvider);

  if (sends("logs")) {
    loggerProvider = new LoggerProvider({
      resource,
      processors: [
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter(exporterOptions("logs")),
        }),
      ],
    });
    sendLogLinesTo(
      new OtlpLogStream(loggerProvider.getLogger("@raven/backend-ts"))
    );
    sent.push("logs");
  }

  if (sends("metrics")) {
    // Registered before createApp(), because @hono/otel takes its meter when
    // the middleware is created. pg-boss looks the provider up on each use.
    meterProvider = new MeterProvider({
      resource,
      views: [
        {
          // @hono/otel puts service.name and service.version on every point,
          // empty unless configured. The resource already names the service.
          meterName: "@hono/otel",
          attributesProcessors: [
            createDenyListAttributesProcessor([
              ATTR_SERVICE_NAME,
              ATTR_SERVICE_VERSION,
            ]),
          ],
        },
      ],
      readers: [
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter(exporterOptions("metrics")),
        }),
      ],
    });
    metrics.setGlobalMeterProvider(meterProvider);
    sent.push("metrics");
  }

  logger.info(
    {
      exportOrigin: sent.length > 0 ? new URL(OTLP_ENDPOINT).origin : null,
      signals: sent,
    },
    "Telemetry configured"
  );
}

/**
 * Flushes the spans, log records and metrics not yet exported, giving up after
 * `timeoutMs` so a slow collector can't hold up shutdown.
 */
export async function shutdownTelemetry(timeoutMs: number): Promise<void> {
  if (!tracerProvider) return;
  // Lines logged from here on, such as a failed flush, stay on the console
  // and in the log file.
  sendLogLinesTo(null);
  const providers = [tracerProvider, loggerProvider, meterProvider].filter(
    (p) => p !== null
  );
  tracerProvider = null;
  loggerProvider = null;
  meterProvider = null;
  const shuttingDown = Promise.all(
    providers.map((provider) =>
      provider
        .shutdown()
        .catch((err: unknown) =>
          logger.warn({ err }, "Could not flush telemetry on shutdown")
        )
    )
  );
  let timer: NodeJS.Timeout | undefined;
  const timedOut = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  await Promise.race([shuttingDown, timedOut]);
  clearTimeout(timer);
}
