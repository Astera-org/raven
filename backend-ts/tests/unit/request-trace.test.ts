import { createApp } from "#src/app.js";
import { initConfig } from "#src/config.js";
import type * as AuthModule from "#src/lib/auth.js";
import { logger, traceContextMixin } from "#src/lib/logger.js";
import {
  requestSpan,
  traceIdHeader,
} from "#src/lib/middleware/request-tracing.js";
import { context, SpanKind, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import { memoryAdapter } from "better-auth/adapters/memory";
import { Hono } from "hono";
import { contextStorage, tryGetContext } from "hono/context-storage";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import pino from "pino";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { captureLogLines } from "./helpers/capture-log-lines.js";

// A real better-auth instance on an in-memory database, so requests get
// through authMiddleware without MySQL.
vi.mock("#src/lib/auth.js", async (importOriginal) => {
  const actual = await importOriginal<typeof AuthModule>();
  return {
    ...actual,
    getAuth: () => actual.generateAuth(memoryAdapter({})),
  };
});

const TRACE_ID = /^[0-9a-f]{32}$/;
const spans = new InMemorySpanExporter();
let tempDir: string;

beforeAll(() => {
  context.setGlobalContextManager(
    new AsyncLocalStorageContextManager().enable()
  );
  trace.setGlobalTracerProvider(
    new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter: spans })],
    })
  );
});

afterAll(() => {
  trace.disable();
  context.disable();
});

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "raven-request-trace-"));
  const configPath = join(tempDir, "raven.toml");
  writeFileSync(
    configPath,
    `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://app.example.com"
BASE_URL_ADMIN = "https://admin.example.com"
BASE_URL_API = "https://api.example.com/api"
ENVIRONMENT = "test"
`
  );
  initConfig(configPath);
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
  spans.reset();
});

const logged = captureLogLines();

describe("the app", () => {
  it.each([
    ["a successful request", "GET", "/api/health", {}, 200],
    [
      "an OPTIONS preflight",
      "OPTIONS",
      "/api/orgs",
      {
        Origin: "https://app.example.com",
        "Access-Control-Request-Method": "GET",
      },
      204,
    ],
    ["a trailing-slash redirect", "GET", "/api/health/", {}, 308],
    [
      "a refused cross-site write",
      "POST",
      "/api/publications/add_org",
      { Origin: "https://evil.example.com" },
      403,
    ],
    ["an unknown v1 route", "GET", "/api/v1/does-not-exist", {}, 404],
  ] as const)(
    "returns the trace ID on %s",
    async (_case, method, path, headers, status) => {
      const res = await createApp().request(path, { method, headers });
      expect(res.status).toBe(status);
      expect(res.headers.get("X-Trace-Id")).toMatch(TRACE_ID);
    }
  );

  it("returns the trace ID on a 500, matching the logged lines", async () => {
    logged.length = 0;
    // Without initDb(), the route's repository throws.
    const res = await createApp().request("/api/v1/orgs");

    expect(res.status).toBe(500);
    const traceId = res.headers.get("X-Trace-Id");
    expect(traceId).toMatch(TRACE_ID);
    expect(logged.find((line) => line.msg === "Unhandled error")).toMatchObject(
      { trace_id: traceId }
    );
    expect(logged.find((line) => line.msg === "HTTP request")).toMatchObject({
      trace_id: traceId,
      status: 500,
    });
  });

  it("lets frontends read the header", async () => {
    const res = await createApp().request("/api/health", {
      headers: { Origin: "https://app.example.com" },
    });
    expect(res.headers.get("Access-Control-Expose-Headers")).toBe("X-Trace-Id");
  });

  it("ignores a caller's trace context", async () => {
    const res = await createApp().request("/api/health", {
      headers: {
        traceparent: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01",
      },
    });
    expect(res.headers.get("X-Trace-Id")).toMatch(TRACE_ID);
    expect(res.headers.get("X-Trace-Id")).not.toBe(
      "0af7651916cd43dd8448eb211c80319c"
    );
  });

  it("names the span by route and records the URL without its query string", async () => {
    await createApp().request("/api/health?token=secret");

    const span = spans
      .getFinishedSpans()
      .find((finished) => finished.kind === SpanKind.SERVER);
    expect(span?.name).toBe("GET /api/health");
    expect(span?.attributes["url.full"]).toBe("http://localhost/api/health");
  });
});

describe("request tracing", () => {
  it("gives concurrent requests their own trace IDs, carried by their log lines", async () => {
    const lines: Record<string, unknown>[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
        callback();
      },
    });
    const log = pino({ mixin: traceContextMixin }, sink);
    const app = new Hono();
    app.use("*", requestSpan());
    app.use("*", traceIdHeader);
    app.get("/work/:name", async (c) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.info({ name: c.req.param("name") }, "deep in the handler");
      return c.text("ok");
    });

    const [first, second] = await Promise.all([
      app.request("/work/first"),
      app.request("/work/second"),
    ]);

    const firstId = first.headers.get("X-Trace-Id");
    const secondId = second.headers.get("X-Trace-Id");
    expect(firstId).toMatch(TRACE_ID);
    expect(secondId).toMatch(TRACE_ID);
    expect(firstId).not.toBe(secondId);
    expect(lines.find((line) => line.name === "first")?.trace_id).toBe(firstId);
    expect(lines.find((line) => line.name === "second")?.trace_id).toBe(
      secondId
    );
  });
});

describe("user on log lines", () => {
  const ALICE = "01JF6Q4ZAR0000000000000001";
  const BOB = "01JF6Q4ZAR0000000000000002";

  // Stands in for authMiddleware: sets `user` from a test header.
  function appWithUsers() {
    const app = new Hono<{ Variables: { user: { id: string } | null } }>();
    app.use("*", requestSpan());
    app.use("*", contextStorage());
    app.use("*", async (c, next) => {
      logger.info("before auth");
      const id = c.req.header("x-test-user");
      c.set("user", id ? { id } : null);
      await next();
    });
    app.get("/", async (c) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      logger.info({ caller: c.req.header("x-test-user") ?? "none" }, "handled");
      return c.text("ok");
    });
    return app;
  }

  it("adds the signed-in user's ID once auth has run, per request", async () => {
    logged.length = 0;
    const app = appWithUsers();
    await Promise.all([
      app.request("/", { headers: { "x-test-user": ALICE } }),
      app.request("/", { headers: { "x-test-user": BOB } }),
    ]);

    const handled = logged.filter((line) => line.msg === "handled");
    expect(handled.find((line) => line.caller === ALICE)?.userId).toBe(ALICE);
    expect(handled.find((line) => line.caller === BOB)?.userId).toBe(BOB);
    for (const line of logged.filter((l) => l.msg === "before auth")) {
      expect(line).not.toHaveProperty("userId");
    }
  });

  it("adds no user ID when signed out or outside a request", async () => {
    logged.length = 0;
    await appWithUsers().request("/");
    logger.info("outside a request");

    const handled = logged.find((line) => line.msg === "handled");
    expect(handled).toMatchObject({ caller: "none" });
    expect(handled).not.toHaveProperty("userId");
    expect(
      logged.find((line) => line.msg === "outside a request")
    ).not.toHaveProperty("userId");
  });

  it("gives the app's log calls the request's context", async () => {
    const paths: (string | undefined)[] = [];
    const info = vi.spyOn(logger, "info").mockImplementation(() => {
      paths.push(tryGetContext()?.req.path);
    });
    try {
      await createApp().request("/api/health");
    } finally {
      info.mockRestore();
    }

    expect(paths).toContain("/api/health");
  });

  it("logs an anonymous request to the app without a user ID", async () => {
    logged.length = 0;
    const res = await createApp().request("/api/health");

    expect(res.status).toBe(200);
    const line = logged.find((l) => l.msg === "HTTP request");
    expect(line).toMatchObject({ trace_id: res.headers.get("X-Trace-Id") });
    expect(line).not.toHaveProperty("userId");
  });
});
