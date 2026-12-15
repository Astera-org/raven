import { afterAll, beforeAll, vi } from "vitest";

/**
 * Collects the JSON lines the shared logger writes to stdout, for the whole
 * test file. Call it at the top level of the file: the spy has to be in place
 * before anything in the file logs, because the logger's console stream waits
 * for each write's callback, which the test runner's own stdout can hold back,
 * delaying every later line. Clear the array with `lines.length = 0`.
 */
export function captureLogLines(): Record<string, unknown>[] {
  const lines: Record<string, unknown>[] = [];
  let restore: (() => void) | undefined;

  beforeAll(() => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(((
      chunk: string | Uint8Array,
      encoding?: unknown,
      callback?: unknown
    ) => {
      const line = chunk.toString();
      if (line.startsWith("{")) {
        lines.push(JSON.parse(line) as Record<string, unknown>);
      }
      const done = typeof encoding === "function" ? encoding : callback;
      if (typeof done === "function") done();
      return true;
    }) as typeof process.stdout.write);
    restore = () => write.mockRestore();
  });

  afterAll(() => restore?.());

  return lines;
}
