import { getConfig } from "#src/config.js";
import { scrubText } from "#src/lib/sensitive-text.js";
import type { AppEnv } from "#src/types/hono.js";
import { isSpanContextValid, trace } from "@opentelemetry/api";
import { DrizzleQueryError } from "drizzle-orm";
import { tryGetContext } from "hono/context-storage";
import { Writable } from "node:stream";
import pino from "pino";
import pretty from "pino-pretty";

const LEVELS: Record<string, number> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60,
};

function meetsMinLevel(chunk: Buffer, minLevel: number): boolean {
  try {
    return (
      (JSON.parse(chunk.toString()) as { level: number }).level >= minLevel
    );
  } catch {
    // Unparsable chunk (shouldn't normally happen) — write it through.
    return true;
  }
}

// Console destination: filters by level, then forwards to whatever
// `dest` is currently set to — raw stdout by default, swapped to a
// pretty-printed stream in dev by configureLogLevel().
class ConsoleGateStream extends Writable {
  minLevel: number = 30;
  dest: Writable = process.stdout;

  override _write(
    chunk: Buffer,
    enc: BufferEncoding,
    done: (error?: Error | null) => void
  ) {
    if (meetsMinLevel(chunk, this.minLevel)) {
      this.dest.write(chunk, enc, done);
    } else {
      done();
    }
  }
}

// Filters by level, then forwards writes to dest when set; null means file
// logging is disabled (dev mode).
class GateStream extends Writable {
  minLevel: number = 30;
  dest: Writable | null = null;

  override _write(
    chunk: Buffer,
    _enc: BufferEncoding,
    done: (error?: Error | null) => void
  ) {
    // Doesn't wait for dest's write() callback: a pino.transport()
    // thread-stream ignores it.
    if (meetsMinLevel(chunk, this.minLevel)) {
      this.dest?.write(chunk);
    }
    done();
  }
}

/**
 * Adds the active span's IDs to every log line, so one trace ID finds every
 * line written while handling a request or job. The field names are the ones
 * log tools expect from OpenTelemetry.
 */
export function traceContextMixin(): Record<string, string> {
  const spanContext = trace.getActiveSpan()?.spanContext();
  if (!spanContext || !isSpanContextValid(spanContext)) return {};
  return {
    trace_id: spanContext.traceId,
    span_id: spanContext.spanId,
    trace_flags: spanContext.traceFlags.toString(16).padStart(2, "0"),
  };
}

/**
 * Adds the signed-in user's ULID to lines logged while handling their
 * request. Adds nothing outside a request, before auth has run, or when
 * signed out.
 */
export function userContextMixin(): Record<string, string> {
  const user = tryGetContext<AppEnv>()?.var.user;
  return user ? { userId: user.id } : {};
}

// Credential fields, redacted at the top level and one level down. pino's `*`
// matches a single level, so deeper paths have to be listed one by one.
const SECRET_FIELDS = [
  "authorization",
  "cookie",
  "password",
  "token",
  "accessToken",
  "access_token",
  "refreshToken",
  "refresh_token",
  "idToken",
  "id_token",
  "secret",
  "clientSecret",
  "client_secret",
  "apiKey",
  "privateKey",
  "private_key",
];

// Credential headers, redacted under `headers` at the top level and one level
// down. Hono lowercases header names, but other sources, like a fetch
// Response turned into an object, may not.
const SECRET_HEADERS = ["authorization", "cookie", "set-cookie"];

/** A name with its first letter, and each letter after a hyphen, capitalised. */
function capitalised(name: string): string {
  return name.replace(
    /(^|-)([a-z])/g,
    (_, start: string, letter: string) => `${start}${letter.toUpperCase()}`
  );
}

// pino's redaction matches names exactly, so the capitalised forms
// (Password, Authorization, Set-Cookie) are listed too.
const SECRET_NAMES = [...SECRET_FIELDS, ...SECRET_FIELDS.map(capitalised)];
const HEADER_NAMES = [...SECRET_HEADERS, ...SECRET_HEADERS.map(capitalised)];

const REDACT_PATHS = [
  ...SECRET_NAMES,
  ...SECRET_NAMES.map((field) => `*.${field}`),
  ...HEADER_NAMES.flatMap((header) => [
    `headers["${header}"]`,
    `*.headers["${header}"]`,
  ]),
];

// Set by configureLogLevel() from LOG_SCRUB_SENSITIVE. When on, log lines leave
// out values that can identify people or grant access: query parameters,
// values echoed by the database, and URL query strings, which can carry access
// keys or tokens.
let scrubSensitiveValues = false;

/** Drops a URL's query string and fragment. */
export function withoutQuery(url: string): string {
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
}

/** A URL as it should appear in a log line: without its query string when scrubbing. */
export function urlForLog(url: string): string {
  return scrubSensitiveValues ? withoutQuery(url) : url;
}

/**
 * Applies scrubText to every string in a value, at any depth, as it will
 * appear in the JSON log line. Returns copies: pino hands over an error's
 * fields by reference, so changing them in place would change the caller's
 * objects.
 */
function scrubValue(value: unknown, ancestors: Set<object>): unknown {
  if (typeof value === "string") return scrubText(value);
  if (typeof value !== "object" || value === null) return value;
  // Match JSON.stringify, which logs what toJSON returns (a URL's href, say).
  if (typeof (value as { toJSON?: unknown }).toJSON === "function") {
    return scrubValue((value as { toJSON: () => unknown }).toJSON(), ancestors);
  }
  if (ancestors.has(value)) return "[Circular]";
  ancestors.add(value);
  // A mysql2 error's `sql` is the statement with its values substituted in,
  // so it's dropped wherever it turns up. `sqlMessage` marks such an error.
  const isMysqlError =
    typeof (value as { sqlMessage?: unknown }).sqlMessage === "string";
  const scrubbed = Array.isArray(value)
    ? value.map((item) => scrubValue(item, ancestors))
    : Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => !(isMysqlError && key === "sql"))
          .map(([key, item]) => [key, scrubValue(item, ancestors)])
      );
  ancestors.delete(value);
  return scrubbed;
}

/** The failed queries in an error and its chain of causes. */
function failedQueriesIn(err: unknown): DrizzleQueryError[] {
  const queries: DrizzleQueryError[] = [];
  const seen = new Set<unknown>();
  for (let e = err; e instanceof Error && !seen.has(e); e = e.cause) {
    seen.add(e);
    if (e instanceof DrizzleQueryError) queries.push(e);
  }
  return queries;
}

/**
 * Removes values from a serialized error: a failed query's bound parameters,
 * a mysql2 error's `sql` with its values substituted in, the value in a
 * duplicate-key message, and URL query strings in any of its
 * fields, such as the `url` an UnsupportedMediaError keeps.
 */
export function scrubSerializedError(
  err: unknown,
  serialized: pino.SerializedError
): pino.SerializedError {
  // pino passes anything that isn't an error, such as a string, through
  // as it is. Spreading one would turn it into an object.
  const passedThrough: unknown = serialized;
  if (typeof passedThrough !== "object" || passedThrough === null) {
    return scrubValue(passedThrough, new Set()) as pino.SerializedError;
  }
  const unscrubbed: Record<string, unknown> = { ...serialized };
  // pino folds the messages and stacks of causes into the outer error's, so a
  // failed query's parameters show up there even when it was wrapped.
  for (const query of failedQueriesIn(err)) {
    // Drizzle appends the parameters to the message as "\nparams: a,b".
    const paramsLine = `\nparams: ${String(query.params)}`;
    for (const key of ["message", "stack"]) {
      const text = unscrubbed[key];
      if (typeof text === "string") {
        unscrubbed[key] = text.replaceAll(paramsLine, "");
      }
    }
  }
  if (err instanceof DrizzleQueryError) delete unscrubbed.params;
  return scrubValue(unscrubbed, new Set()) as pino.SerializedError;
}

function serializeError(err: Error): pino.SerializedError {
  const serialized = pino.stdSerializers.err(err);
  return scrubSensitiveValues
    ? scrubSerializedError(err, serialized)
    : serialized;
}

const consoleStream = new ConsoleGateStream();
const gatedFile = new GateStream();
const gatedOtlp = new GateStream();

export const logger = pino(
  {
    level: "debug",
    mixin: () => ({ ...traceContextMixin(), ...userContextMixin() }),
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    serializers: { err: serializeError },
    // No custom `timestamp` — default epoch-ms `time` is timezone-agnostic
    // and correct for storage/parsing in test/prod. In dev, pino-pretty's
    // `translateTime: "SYS:..."` converts it using the system TZ for display.
    formatters: {
      level: (label, number) => {
        return {
          label,
          level: number,
        };
      },
    },
  },
  pino.multistream([
    { stream: consoleStream, level: "trace" },
    { stream: gatedFile, level: "debug" },
    { stream: gatedOtlp, level: "debug" },
  ])
);

/**
 * Also writes each JSON line to `dest`, after redaction and the
 * LOG_SCRUB_SENSITIVE scrub, at LOG_LEVEL and above; null stops. initTelemetry() uses this to send
 * logs over OTLP.
 */
export function sendLogLinesTo(dest: Writable | null): void {
  gatedOtlp.dest = dest;
}

export function configureLogLevel(): void {
  const {
    LOG_SCRUB_SENSITIVE,
    SERVER_DEBUG,
    LOG_LEVEL: level,
    LOG_FILE,
    LOG_ROTATION,
    LOG_MAX_SIZE,
    LOG_TO_FILE,
  } = getConfig();
  // eslint-disable-next-line no-console
  console.log("Configuring log level to", level);
  scrubSensitiveValues = LOG_SCRUB_SENSITIVE;
  consoleStream.minLevel = LEVELS[level] ?? 30;
  gatedFile.minLevel = LEVELS[level] ?? 30;
  gatedOtlp.minLevel = LEVELS[level] ?? 30;

  consoleStream.dest = SERVER_DEBUG
    ? pretty({
        colorize: process.stdout.isTTY ?? false,
        translateTime: "SYS:yyyy-mm-dd HH:MM:ss.l o",
        // Keeps pino-pretty's default (hostname) and drops the span fields
        // that add a line each; trace_id is enough to follow a request in dev.
        ignore: "hostname,span_id,trace_flags",
      })
    : process.stdout;

  // LOG_TO_FILE overrides the default; otherwise file logging is off in debug/dev mode.
  const enableFile = LOG_TO_FILE !== null ? LOG_TO_FILE : !SERVER_DEBUG;
  if (enableFile) {
    gatedFile.dest = pino.transport({
      target: "pino-roll",
      options: {
        file: LOG_FILE,
        frequency: LOG_ROTATION,
        mkdir: true,
        size: LOG_MAX_SIZE,
        dateFormat: "yyyy-MM-dd-HH-mm-ss",
        extension: ".log",
      },
    });
  }
}
