import { getPgBossConfig } from "#src/lib/queue/pg-boss.js";
import {
  defaultTextMapSetter,
  propagation,
  ROOT_CONTEXT,
  trace,
  TraceFlags,
} from "@opentelemetry/api";
import { describe, expect, it } from "vitest";

describe("getPgBossConfig", () => {
  it("stores the queuing request's traceparent on jobs, and no baggage", () => {
    const { openTelemetry } = getPgBossConfig({
      connectionString: "postgres://raven@localhost/raven",
    });
    expect(openTelemetry.propagateContext).toBe(true);

    const withSpan = trace.setSpanContext(ROOT_CONTEXT, {
      traceId: "0af7651916cd43dd8448eb211c80319c",
      spanId: "b7ad6b7169203331",
      traceFlags: TraceFlags.SAMPLED,
    });
    const withBaggage = propagation.setBaggage(
      withSpan,
      propagation.createBaggage({ email: { value: "someone@example.com" } })
    );
    const carrier: Record<string, string> = {};
    openTelemetry.propagator.inject(withBaggage, carrier, defaultTextMapSetter);

    expect(carrier).toEqual({
      traceparent: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01",
    });
  });
});
