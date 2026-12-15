import { httpInstrumentationMiddleware } from "@hono/otel";
import { isSpanContextValid, trace } from "@opentelemetry/api";
import { createMiddleware } from "hono/factory";

export const TRACE_ID_HEADER = "X-Trace-Id";

/**
 * Runs each request in a span of a new trace: incoming `traceparent` headers
 * are ignored, because initTelemetry registers no global propagator. Spans
 * record the URL without its query string, which can carry tokens
 * (unsubscribe and email verification links).
 */
export function requestSpan() {
  return httpInstrumentationMiddleware({
    getUrlFull: (c) => {
      const url = new URL(c.req.url);
      url.search = "";
      return url.href;
    },
  });
}

/**
 * Returns the request's trace ID, so a client can quote it when reporting a
 * problem. Set after the handler runs, so error and not-found responses get it
 * too.
 */
export const traceIdHeader = createMiddleware(async (c, next) => {
  await next();
  const spanContext = trace.getActiveSpan()?.spanContext();
  if (spanContext && isSpanContextValid(spanContext)) {
    c.header(TRACE_ID_HEADER, spanContext.traceId);
  }
});
