// What logs and traces leave out of error text when LOG_SCRUB_SENSITIVE is on:
// values that can identify people or grant access.

const URL_QUERY = /(https?:\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/g;
const DUPLICATE_ENTRY = /(Duplicate entry ')[\s\S]*?(' for key)/g;
const FAILED_QUERY = "Failed query: ";
const PARAMS = "\nparams: ";

/**
 * Removes the value from a duplicate-key message and the query string from
 * each URL, which can carry access keys or tokens.
 */
export function scrubText(text: string): string {
  return text
    .replace(DUPLICATE_ENTRY, "$1[redacted]$2")
    .replace(URL_QUERY, "$1");
}

/**
 * A DrizzleQueryError's message, "Failed query: <query>\nparams: <params>",
 * without its bound parameters. Other text comes back unchanged.
 */
export function withoutQueryParams(message: string): string {
  if (!message.startsWith(FAILED_QUERY)) return message;
  // The query has placeholders for its values, so the first "\nparams: " is
  // the one Drizzle added.
  const paramsStart = message.indexOf(PARAMS);
  return paramsStart === -1 ? message : message.slice(0, paramsStart);
}
