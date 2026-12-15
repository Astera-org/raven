import { initConfig } from "#src/config.js";
import {
  MediaTooLargeError,
  UnsupportedMediaError,
} from "#src/lib/errors/media-errors.js";
import {
  configureLogLevel,
  logger,
  scrubSerializedError,
  urlForLog,
  withoutQuery,
} from "#src/lib/logger.js";
import { DrizzleQueryError } from "drizzle-orm";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterAll, describe, expect, it } from "vitest";
import { captureLogLines } from "./helpers/capture-log-lines.js";

const logged = captureLogLines();
const tempDir = mkdtempSync(join(tmpdir(), "raven-logger-production-"));

function configureFor(environment: string, lines = "") {
  const configPath = join(tempDir, "raven.toml");
  writeFileSync(
    configPath,
    `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
ENVIRONMENT = "${environment}"
LOG_TO_FILE = false
${lines}
`
  );
  initConfig(configPath);
  configureLogLevel();
}

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function failedInsert() {
  const cause = Object.assign(
    new Error("Duplicate entry 'alice@real.example' for key 'users.email'"),
    { code: "ER_DUP_ENTRY" }
  );
  return new DrizzleQueryError(
    "insert into `users` (`email`, `token`) values (?, ?)",
    ["alice@real.example", "tok-4f9a"],
    cause
  );
}

const MEDIA_URL = "https://lh7-rt.googleusercontent.com/docsz/AD_4nX?key=k-77";

describe("withoutQuery", () => {
  it.each([
    [MEDIA_URL, "https://lh7-rt.googleusercontent.com/docsz/AD_4nX"],
    ["https://example.com/a.png#part", "https://example.com/a.png"],
    ["https://example.com/a.png", "https://example.com/a.png"],
  ])("turns %s into %s", (url, expected) => {
    expect(withoutQuery(url)).toBe(expected);
  });
});

describe("scrubSerializedError", () => {
  it("removes a failed query's parameters and the duplicate value, keeping the query", () => {
    const err = failedInsert();
    const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

    expect(scrubbed.query).toBe(err.query);
    expect(scrubbed).not.toHaveProperty("params");
    for (const text of [scrubbed.message, scrubbed.stack]) {
      expect(text).toContain("Failed query: insert into `users`");
      expect(text).toContain(
        "Duplicate entry '[redacted]' for key 'users.email'"
      );
      expect(text).not.toContain("alice@real.example");
      expect(text).not.toContain("tok-4f9a");
    }
  });

  it.each([
    ["once", (cause: Error) => new Error("Could not save", { cause })],
    [
      "twice",
      (cause: Error) =>
        new Error("Import failed", {
          cause: new Error("Could not save", { cause }),
        }),
    ],
  ])(
    "removes a failed query's parameters when it was wrapped %s",
    (_, wrap) => {
      const err = wrap(failedInsert());
      const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

      for (const text of [scrubbed.message, scrubbed.stack]) {
        expect(text).toContain("Failed query: insert into `users`");
        expect(text).not.toContain("alice@real.example");
        expect(text).not.toContain("tok-4f9a");
      }
    }
  );

  it("drops a mysql2 error's SQL, which has the values substituted in", () => {
    // As mysql2's query() throws it when Drizzle doesn't wrap it, such as
    // the named-lock pool's queries.
    const err = Object.assign(
      new Error("Duplicate entry 'alice@real.example' for key 'users.email'"),
      {
        code: "ER_DUP_ENTRY",
        sqlMessage:
          "Duplicate entry 'alice@real.example' for key 'users.email'",
        sql: "insert into `users` (`email`) values ('alice@real.example')",
      }
    );
    const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

    expect(scrubbed).not.toHaveProperty("sql");
    expect(scrubbed.code).toBe("ER_DUP_ENTRY");
    expect(JSON.stringify(scrubbed)).not.toContain("alice@real.example");
  });

  it("drops the SQL of a mysql2 error kept in another error's field", () => {
    const err = Object.assign(new Error("Lock failed"), {
      driverError: {
        sqlMessage: "Lock wait timeout exceeded",
        sql: "SELECT GET_LOCK('user:alice@real.example', 5)",
      },
    });
    const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

    expect(JSON.stringify(scrubbed)).not.toContain("alice@real.example");
    expect(scrubbed.driverError).toEqual({
      sqlMessage: "Lock wait timeout exceeded",
    });
  });

  it("stops at a cause chain that loops back on itself", () => {
    const err = new Error("Outer");
    err.cause = new Error("Inner", { cause: err });
    const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

    expect(scrubbed.message).toContain("Outer");
  });

  it("drops query strings from URLs in error messages", () => {
    const err = new Error(`Failed to download ${MEDIA_URL} (HTTP 403).`);
    const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

    expect(scrubbed.message).toBe(
      "Failed to download https://lh7-rt.googleusercontent.com/docsz/AD_4nX (HTTP 403)."
    );
    expect(scrubbed.stack).not.toContain("k-77");
  });

  it.each([
    [
      "UnsupportedMediaError's url",
      new UnsupportedMediaError("exe", MEDIA_URL),
    ],
    ["MediaTooLargeError's label", new MediaTooLargeError(MEDIA_URL, 1024)],
  ])("drops query strings from %s", (_, err) => {
    const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

    expect(JSON.stringify(scrubbed)).not.toContain("k-77");
    expect(JSON.stringify(scrubbed)).toContain(
      "https://lh7-rt.googleusercontent.com/docsz/AD_4nX"
    );
  });

  it("drops query strings from nested fields, without changing the error", () => {
    const request = { url: MEDIA_URL, redirects: [new URL(MEDIA_URL)] };
    const err = Object.assign(new Error("Request failed"), {
      request,
      inner: Object.assign(new Error("Socket closed"), { url: MEDIA_URL }),
    });
    const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

    expect(scrubbed.request).toEqual({
      url: "https://lh7-rt.googleusercontent.com/docsz/AD_4nX",
      redirects: ["https://lh7-rt.googleusercontent.com/docsz/AD_4nX"],
    });
    expect(JSON.stringify(scrubbed)).not.toContain("k-77");
    expect(err.request.url).toBe(MEDIA_URL);
    expect(err.inner.url).toBe(MEDIA_URL);
  });

  it("keeps non-string fields, and marks circular references", () => {
    const loop: Record<string, unknown> = { name: "loop" };
    loop.self = loop;
    const shared = { url: MEDIA_URL };
    const err = Object.assign(new Error("Failed"), {
      status: 403,
      retryable: false,
      loop,
      first: shared,
      second: shared,
    });
    const scrubbed = scrubSerializedError(err, pino.stdSerializers.err(err));

    expect(scrubbed).toMatchObject({
      status: 403,
      retryable: false,
      loop: { name: "loop", self: "[Circular]" },
      // A value reached twice, but not inside itself, isn't circular.
      first: { url: "https://lh7-rt.googleusercontent.com/docsz/AD_4nX" },
      second: { url: "https://lh7-rt.googleusercontent.com/docsz/AD_4nX" },
    });
  });
});

describe("the logger", () => {
  it("scrubs errors and URLs in production", () => {
    configureFor("production");
    logged.length = 0;
    logger.error(
      { err: failedInsert(), url: urlForLog(MEDIA_URL) },
      "Media upload failed"
    );

    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({
      url: "https://lh7-rt.googleusercontent.com/docsz/AD_4nX",
    });
    const line = JSON.stringify(logged[0]);
    for (const value of ["alice@real.example", "tok-4f9a", "k-77"]) {
      expect(line).not.toContain(value);
    }
  });

  it("scrubs the URL a media error keeps in production", () => {
    configureFor("production");
    logged.length = 0;
    logger.error(
      { err: new UnsupportedMediaError(null, MEDIA_URL) },
      "Media upload failed"
    );

    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({
      err: { url: "https://lh7-rt.googleusercontent.com/docsz/AD_4nX" },
    });
    expect(JSON.stringify(logged[0])).not.toContain("k-77");
  });

  it("scrubs a wrapped failed query in production", () => {
    configureFor("production");
    logged.length = 0;
    logger.error(
      { err: new Error("Could not save", { cause: failedInsert() }) },
      "Media upload failed"
    );

    expect(logged).toHaveLength(1);
    const line = JSON.stringify(logged[0]);
    expect(line).toContain("Failed query: insert into `users`");
    for (const value of ["alice@real.example", "tok-4f9a"]) {
      expect(line).not.toContain(value);
    }
  });

  it.each([
    ["a string", "request failed"],
    ["a number", 42],
    ["null", null],
  ])("logs %s under err as it is in production", (_, err) => {
    configureFor("production");
    logged.length = 0;
    logger.error({ err }, "Request failed");

    expect(logged).toHaveLength(1);
    expect(logged[0]).toHaveProperty("err", err);
  });

  it("drops query strings from a string under err in production", () => {
    configureFor("production");
    logged.length = 0;
    logger.error({ err: `Failed to fetch ${MEDIA_URL}` }, "Request failed");

    expect(logged[0]).toHaveProperty(
      "err",
      "Failed to fetch https://lh7-rt.googleusercontent.com/docsz/AD_4nX"
    );
  });

  it("logs errors without a stack or a string message in production", () => {
    configureFor("production");
    logged.length = 0;
    const noStack = new Error("No stack");
    delete noStack.stack;
    // pino doesn't treat an error with a non-string message as an error, so
    // it reaches the scrub without a string message or stack.
    const oddMessage = Object.assign(failedInsert(), { message: 42 });
    logger.error({ err: noStack }, "First failure");
    logger.error({ err: oddMessage }, "Second failure");

    expect(logged).toHaveLength(2);
    expect(logged[0]).toMatchObject({ err: { message: "No stack" } });
    expect(JSON.stringify(logged[1])).not.toContain("tok-4f9a");
  });

  it("scrubs in staging too, so a copy of real data stays out of the logs", () => {
    configureFor("staging");
    logged.length = 0;
    logger.error(
      { err: failedInsert(), url: urlForLog(MEDIA_URL) },
      "Media upload failed"
    );

    const line = JSON.stringify(logged[0]);
    for (const value of ["alice@real.example", "tok-4f9a", "k-77"]) {
      expect(line).not.toContain(value);
    }
  });

  // Its default, off in local development, is tested with the config: with
  // SERVER_DEBUG on, the console prints lines this file can't capture.
  it("keeps the full detail when LOG_SCRUB_SENSITIVE is off, for debugging", () => {
    configureFor("staging", "LOG_SCRUB_SENSITIVE = false");
    logged.length = 0;
    logger.error(
      { err: failedInsert(), url: urlForLog(MEDIA_URL) },
      "Media upload failed"
    );

    expect(logged).toHaveLength(1);
    const line = JSON.stringify(logged[0]);
    for (const value of ["alice@real.example", "tok-4f9a", "k-77"]) {
      expect(line).toContain(value);
    }
  });
});
