import { scrubText, withoutQueryParams } from "#src/lib/sensitive-text.js";
import type { Attributes } from "@opentelemetry/api";
import type { ExportResult } from "@opentelemetry/core";
import type {
  ReadableSpan,
  SpanExporter,
  TimedEvent,
} from "@opentelemetry/sdk-trace";
import { ATTR_EXCEPTION_MESSAGE } from "@opentelemetry/semantic-conventions";

/**
 * Passes spans on to `exporter` without the values scrubbed logs leave out:
 * a failed query's parameters, the value in a duplicate-key message, and URL
 * query strings. @hono/otel and pg-boss record a failed request's or job's
 * error on its span: the message and stack in an exception event, and the
 * message again as the span's status.
 */
export class ScrubbingSpanExporter implements SpanExporter {
  constructor(private readonly exporter: SpanExporter) {}

  export(spans: ReadableSpan[], done: (result: ExportResult) => void): void {
    this.exporter.export(spans.map(scrubSpan), done);
  }

  shutdown(): Promise<void> {
    return this.exporter.shutdown();
  }

  async forceFlush(): Promise<void> {
    await this.exporter.forceFlush?.();
  }
}

function scrubSpan(span: ReadableSpan): ReadableSpan {
  // Each failed query's message as recorded, and without its parameters. The
  // stack starts with the message, and the status repeats it.
  const queryMessages = new Map<string, string>();
  for (const event of span.events) {
    const message = event.attributes?.[ATTR_EXCEPTION_MESSAGE];
    if (typeof message !== "string") continue;
    const scrubbed = withoutQueryParams(message);
    if (scrubbed !== message) queryMessages.set(message, scrubbed);
  }
  const scrub = (text: string) => {
    let result = withoutQueryParams(text);
    for (const [message, scrubbed] of queryMessages) {
      result = result.replaceAll(message, scrubbed);
    }
    return scrubText(result);
  };

  const { status } = span;
  return {
    name: span.name,
    kind: span.kind,
    spanContext: () => span.spanContext(),
    parentSpanContext: span.parentSpanContext,
    startTime: span.startTime,
    endTime: span.endTime,
    status:
      status.message === undefined
        ? status
        : { ...status, message: scrub(status.message) },
    attributes: span.attributes,
    links: span.links,
    events: span.events.map((event) => scrubEvent(event, scrub)),
    duration: span.duration,
    ended: span.ended,
    resource: span.resource,
    instrumentationScope: span.instrumentationScope,
    droppedAttributesCount: span.droppedAttributesCount,
    droppedEventsCount: span.droppedEventsCount,
    droppedLinksCount: span.droppedLinksCount,
  };
}

function scrubEvent(
  event: TimedEvent,
  scrub: (text: string) => string
): TimedEvent {
  if (event.name !== "exception" || !event.attributes) return event;
  const attributes: Attributes = {};
  for (const [key, value] of Object.entries(event.attributes)) {
    attributes[key] = typeof value === "string" ? scrub(value) : value;
  }
  return { ...event, attributes };
}
