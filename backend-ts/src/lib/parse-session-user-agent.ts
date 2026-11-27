import {
  type SessionMetadata,
  type SessionUserAgentMetadata,
} from "#src/db/schema.js";
import { UAParser } from "ua-parser-js";

export type CliUserAgent = {
  cliVersion: string;
  /** Node's `os.platform()`, e.g. "darwin", "linux", "win32". */
  platform: string;
  /** Node's `os.release()`, the kernel version (Darwin's, not macOS's). */
  osRelease: string;
  arch: string;
  hostname: string | null;
  nodeVersion: string;
  /** The ULID the CLI stores for the profile; null when it didn't send one. */
  id: string | null;
  /** The name of the CLI profile that signed in; null when it didn't send one. */
  profile: string | null;
};

export type ParsedSessionUserAgent =
  | { variant: "web" }
  /** `cli` is null when the User-Agent is from a CLI version whose format this doesn't recognize. */
  | { variant: "cli"; cli: CliUserAgent | null };

const CLI_PRODUCT_PREFIX = "stacks-cli/";

/** Generous for any field; it only bounds what a client can make us store. */
const MAX_METADATA_TEXT_LENGTH = 255;

// Every field is client-controlled. Header values can carry C1 controls (\x9B
// starts terminal escape sequences), decoding can produce any control
// character, and bidi controls make text display as something else.
const UNSAFE_DISPLAY_CHARACTERS =
  /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

const CLI_PLATFORM_NAMES: Record<string, string> = {
  darwin: "macOS",
  linux: "Linux",
  win32: "Windows",
};

// Hints and ua-parser-js 1.x name some things differently from v2.
const NAME_ALIASES: Record<string, string> = {
  "Google Chrome": "Chrome",
  "Microsoft Edge": "Edge",
  "Mac OS": "macOS",
};

/**
 * Matches the CLI's User-Agent (cli/src/api/auth-client.ts):
 * `stacks-cli/<version> (<platform> <release>; <arch>; node/<version>[; id=<id>; profile=<profile>][; host=<hostname>])`.
 * The hostname is the machine's friendly name, so it may contain spaces,
 * semicolons or parentheses; it comes last so it can run up to the final `)`.
 */
const CLI_USER_AGENT_PATTERN = new RegExp(
  [
    String.raw`^stacks-cli/(?<cliVersion>\S+)`,
    String.raw` \((?<platform>\S+) (?<osRelease>\S+)`,
    String.raw`; (?<arch>[^;]+)`,
    String.raw`; node/(?<nodeVersion>[^;)]+)`,
    String.raw`(?:; id=(?<id>[^;]+); profile=(?<profile>[^;]+))?`,
    String.raw`(?:; host=(?<hostname>.*))?`,
    String.raw`\)$`,
  ].join("")
);

export function parseSessionUserAgent(
  userAgent: string | null | undefined
): ParsedSessionUserAgent {
  if (!userAgent?.startsWith(CLI_PRODUCT_PREFIX)) return { variant: "web" };

  const groups = CLI_USER_AGENT_PATTERN.exec(userAgent)?.groups;
  if (!groups) return { variant: "cli", cli: null };

  const cliVersion = sanitizeMetadataText(groups.cliVersion);
  const platform = sanitizeMetadataText(groups.platform);
  const osRelease = sanitizeMetadataText(groups.osRelease);
  const arch = sanitizeMetadataText(groups.arch);
  const nodeVersion = sanitizeMetadataText(groups.nodeVersion);
  if (!cliVersion || !platform || !osRelease || !arch || !nodeVersion) {
    return { variant: "cli", cli: null };
  }

  return {
    variant: "cli",
    cli: {
      cliVersion,
      platform,
      osRelease,
      arch,
      hostname: sanitizeMetadataText(decodeOrKeep(groups.hostname)) ?? null,
      nodeVersion,
      id: sanitizeMetadataText(groups.id) ?? null,
      profile: sanitizeMetadataText(groups.profile) ?? null,
    },
  };
}

// GREASE brands look like "Not A(Brand", "Not)A;Brand", "Not_A Brand", etc.
const GREASE_BRAND = /not.a.brand/i;

export function parseClientHints(headers: Headers) {
  const brands = [
    ...(headers.get("sec-ch-ua") ?? "").matchAll(/"([^"]+)";\s*v="[^"]*"/g),
  ]
    .map((m) => sanitizeMetadataText(m[1]))
    .filter((b): b is string => !!b && !GREASE_BRAND.test(b));

  return {
    // Prefer the specific brand ("Google Chrome") over the engine ("Chromium")
    browser: normalizeName(brands.find((b) => b !== "Chromium") ?? brands[0]),
    platform: normalizeName(unquote(headers.get("sec-ch-ua-platform"))),
    mobile: headers.get("sec-ch-ua-mobile") === "?1",
    model: unquote(headers.get("sec-ch-ua-model")),
  };
}

function unquote(value: string | null): string | undefined {
  return sanitizeMetadataText(value?.match(/^"(.*)"$/)?.[1]);
}

export function normalizeName(name: string | undefined): string | undefined {
  return name ? (NAME_ALIASES[name] ?? name) : undefined;
}

export function getUserAgentMetadata(
  headers: Headers
): SessionUserAgentMetadata {
  const ua = headers.get("user-agent");
  const userAgent = parseSessionUserAgent(ua);
  if (userAgent.variant === "cli") {
    // ua-parser-js doesn't recognize the CLI's User-Agent.
    const { cli } = userAgent;
    if (!cli) return { variant: "cli" };
    return {
      variant: "cli",
      os: CLI_PLATFORM_NAMES[cli.platform] ?? cli.platform,
      osVersion: cli.osRelease,
      arch: cli.arch,
      hostname: cli.hostname,
      cliVersion: cli.cliVersion,
      nodeVersion: cli.nodeVersion,
      id: cli.id,
      profile: cli.profile,
    };
  }

  const { browser, os, device } = new UAParser(ua ?? "").getResult();
  const hints = parseClientHints(headers);
  // ua-parser-js copies some names and models straight out of the User-Agent
  const deviceModel = sanitizeMetadataText(device.model);

  return {
    variant: "web",
    browser: hints.browser ?? normalizeName(sanitizeMetadataText(browser.name)),
    os: hints.platform ?? normalizeName(sanitizeMetadataText(os.name)),
    // ua-parser-js leaves desktop undefined
    deviceType:
      sanitizeMetadataText(device.type) ??
      (hints.mobile ? "mobile" : "desktop"),
    // Chromium's reduced UA reports "K" as the model on Android
    deviceModel: hints.model ?? (deviceModel === "K" ? undefined : deviceModel),
  };
}

export function getSessionMetadata(headers: Headers): SessionMetadata {
  const rawCity = headers.get("x-vercel-ip-city") || headers.get("cf-ipcity");
  const country =
    headers.get("x-vercel-ip-country") || headers.get("cf-ipcountry");

  return {
    ...getUserAgentMetadata(headers),
    city: sanitizeMetadataText(rawCity && tryDecodeURIComponent(rawCity)),
    country: sanitizeMetadataText(country),
  };
}

/** Session metadata is best-effort, so a malformed escape must not fail sign-in. */
function tryDecodeURIComponent(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

function decodeOrKeep(value: string | undefined): string | undefined {
  return value && (tryDecodeURIComponent(value) ?? value);
}

/** Returns undefined when nothing displayable is left. */
function sanitizeMetadataText(
  value: string | null | undefined
): string | undefined {
  const cleaned = value?.replace(UNSAFE_DISPLAY_CHARACTERS, "").trim();
  if (!cleaned) return undefined;
  // Slice by code point so a surrogate pair isn't split
  return Array.from(cleaned).slice(0, MAX_METADATA_TEXT_LENGTH).join("");
}
