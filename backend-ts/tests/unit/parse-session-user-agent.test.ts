import {
  getSessionMetadata,
  getUserAgentMetadata,
  normalizeName,
  parseClientHints,
  parseSessionUserAgent,
} from "#src/lib/parse-session-user-agent.js";
import { describe, expect, it } from "vitest";

const MAC_CHROME_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const IPHONE_SAFARI_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD_SAFARI_UA =
  "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID_REDUCED_UA =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
const WINDOWS_FIREFOX_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
const CLI_UA =
  "stacks-cli/0.3.1 (darwin 25.5.0; arm64; node/24.11.0; id=01M7R4XRBQWKF2GTZEATAM1NXS; profile=local; host=Ben's MacBook Pro)";

describe("parseSessionUserAgent", () => {
  it("parses the CLI's User-Agent", () => {
    expect(
      parseSessionUserAgent(
        "stacks-cli/0.3.1 (darwin 25.5.0; arm64; node/24.11.0; id=01M7R4XRBQWKF2GTZEATAM1NXS; profile=local; host=Ben's MacBook Pro)"
      )
    ).toEqual({
      variant: "cli",
      cli: {
        cliVersion: "0.3.1",
        platform: "darwin",
        osRelease: "25.5.0",
        arch: "arm64",
        hostname: "Ben's MacBook Pro",
        nodeVersion: "24.11.0",
        id: "01M7R4XRBQWKF2GTZEATAM1NXS",
        profile: "local",
      },
    });
  });

  it("keeps semicolons and parentheses in the hostname", () => {
    const result = parseSessionUserAgent(
      "stacks-cli/1.0.0 (linux 6.8.0-45-generic; x64; node/22.0.0; host=lab (bay 3); rack 2)"
    );
    expect(result).toMatchObject({
      variant: "cli",
      cli: { hostname: "lab (bay 3); rack 2", nodeVersion: "22.0.0" },
    });
  });

  it.each([
    {
      userAgent: "stacks-cli/0.1.0 (darwin 25.5.0; arm64; node/24.15.0)",
      id: null,
      profile: null,
    },
    {
      userAgent:
        "stacks-cli/0.1.0 (darwin 25.5.0; arm64; node/24.15.0; id=01M7R4XRBQWKF2GTZEATAM1NXS; profile=local)",
      id: "01M7R4XRBQWKF2GTZEATAM1NXS",
      profile: "local",
    },
  ])(
    "parses a User-Agent without a hostname: $userAgent",
    ({ userAgent, id, profile }) => {
      expect(parseSessionUserAgent(userAgent)).toEqual({
        variant: "cli",
        cli: {
          cliVersion: "0.1.0",
          platform: "darwin",
          osRelease: "25.5.0",
          arch: "arm64",
          hostname: null,
          nodeVersion: "24.15.0",
          id,
          profile,
        },
      });
    }
  );

  it("keeps a hostname with a malformed escape as sent", () => {
    const result = parseSessionUserAgent(
      "stacks-cli/1.0.0 (linux 6.8.0; x64; node/22.0.0; host=100%)"
    );
    expect(result).toMatchObject({ variant: "cli", cli: { hostname: "100%" } });
  });

  it("strips control and bidi characters from a decoded hostname", () => {
    const result = parseSessionUserAgent(
      "stacks-cli/1.0.0 (linux 6.8.0; x64; node/22.0.0; host=evil%1B%5B31m%E2%80%AEbox%00%0A)"
    );
    expect(result).toMatchObject({
      variant: "cli",
      cli: { hostname: "evil[31mbox" },
    });
  });

  it("treats a hostname with nothing displayable as missing", () => {
    const result = parseSessionUserAgent(
      "stacks-cli/1.0.0 (linux 6.8.0; x64; node/22.0.0; host=%1B%20%0A)"
    );
    expect(result).toMatchObject({ variant: "cli", cli: { hostname: null } });
  });

  it("caps the hostname's length without splitting characters", () => {
    const result = parseSessionUserAgent(
      `stacks-cli/1.0.0 (linux 6.8.0; x64; node/22.0.0; host=${encodeURIComponent("💻".repeat(300))})`
    );
    expect(result).toMatchObject({
      variant: "cli",
      cli: { hostname: "💻".repeat(255) },
    });
  });

  it("strips control characters from fields that aren't decoded", () => {
    const result = parseSessionUserAgent(
      "stacks-cli/1.0.0\x9B (linux 6.8.0; x64\x1B[2J; node/22.0.0; id=01M7R4XRBQWKF2GTZEATAM1NXS; profile=\x9B31mlocal)"
    );
    expect(result).toMatchObject({
      variant: "cli",
      cli: { cliVersion: "1.0.0", arch: "x64[2J", profile: "31mlocal" },
    });
  });

  it("returns a null cli when a required field has nothing displayable", () => {
    expect(
      parseSessionUserAgent(
        "stacks-cli/1.0.0 (linux 6.8.0; \x1B\x9B; node/22.0.0)"
      )
    ).toEqual({ variant: "cli", cli: null });
  });

  it("returns a null cli for an unrecognized CLI format", () => {
    expect(parseSessionUserAgent("stacks-cli/9.0.0")).toEqual({
      variant: "cli",
      cli: null,
    });
  });

  it("treats browsers and missing User-Agents as web", () => {
    expect(
      parseSessionUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
      )
    ).toEqual({ variant: "web" });
    expect(parseSessionUserAgent(null)).toEqual({ variant: "web" });
    expect(parseSessionUserAgent(undefined)).toEqual({ variant: "web" });
  });
});

describe("normalizeName", () => {
  it("maps client-hint and ua-parser-js names to a single spelling", () => {
    expect(normalizeName("Google Chrome")).toBe("Chrome");
    expect(normalizeName("Microsoft Edge")).toBe("Edge");
    expect(normalizeName("Mac OS")).toBe("macOS");
  });

  it("passes other names through and keeps missing names missing", () => {
    expect(normalizeName("Firefox")).toBe("Firefox");
    expect(normalizeName(undefined)).toBeUndefined();
    expect(normalizeName("")).toBeUndefined();
  });
});

describe("parseClientHints", () => {
  it("prefers the specific brand over Chromium and skips GREASE brands", () => {
    const hints = parseClientHints(
      new Headers({
        "sec-ch-ua":
          '"Chromium";v="142", "Google Chrome";v="142", "Not_A Brand";v="99"',
        "sec-ch-ua-platform": '"macOS"',
        "sec-ch-ua-mobile": "?0",
      })
    );
    expect(hints).toEqual({
      browser: "Chrome",
      platform: "macOS",
      mobile: false,
      model: undefined,
    });
  });

  it.each(['"Not A(Brand";v="8"', '"Not)A;Brand";v="24"'])(
    "skips the GREASE brand %s",
    (grease) => {
      const hints = parseClientHints(
        new Headers({ "sec-ch-ua": `${grease}, "Microsoft Edge";v="142"` })
      );
      expect(hints.browser).toBe("Edge");
    }
  );

  it("falls back to Chromium when it's the only real brand", () => {
    const hints = parseClientHints(
      new Headers({ "sec-ch-ua": '"Not_A Brand";v="8", "Chromium";v="142"' })
    );
    expect(hints.browser).toBe("Chromium");
  });

  it("reads mobile and model hints", () => {
    const hints = parseClientHints(
      new Headers({
        "sec-ch-ua-platform": '"Android"',
        "sec-ch-ua-mobile": "?1",
        "sec-ch-ua-model": '"Pixel 9"',
      })
    );
    expect(hints).toMatchObject({
      platform: "Android",
      mobile: true,
      model: "Pixel 9",
    });
  });

  it("strips control characters from hints", () => {
    const hints = parseClientHints(
      new Headers({
        "sec-ch-ua": '"Evil\x1B]0;Browser";v="1"',
        "sec-ch-ua-model": '"Pixel\x9B2J 9"',
      })
    );
    expect(hints).toMatchObject({
      browser: "Evil]0;Browser",
      model: "Pixel2J 9",
    });
  });

  it("treats absent or empty hints as undefined", () => {
    expect(parseClientHints(new Headers({ "sec-ch-ua-model": '""' }))).toEqual({
      browser: undefined,
      platform: undefined,
      mobile: false,
      model: undefined,
    });
  });
});

describe("getUserAgentMetadata", () => {
  it("reports CLI details and a friendly OS name for CLI sessions", () => {
    expect(getUserAgentMetadata(new Headers({ "user-agent": CLI_UA }))).toEqual(
      {
        variant: "cli",
        os: "macOS",
        osVersion: "25.5.0",
        arch: "arm64",
        hostname: "Ben's MacBook Pro",
        cliVersion: "0.3.1",
        nodeVersion: "24.11.0",
        id: "01M7R4XRBQWKF2GTZEATAM1NXS",
        profile: "local",
      }
    );
  });

  it("keeps an unknown CLI platform as-is", () => {
    const metadata = getUserAgentMetadata(
      new Headers({
        "user-agent":
          "stacks-cli/0.3.1 (freebsd 14.1; x64; node/24.11.0; host=box)",
      })
    );
    expect(metadata.os).toBe("freebsd");
  });

  it("records only the variant for an unrecognized CLI format", () => {
    expect(
      getUserAgentMetadata(new Headers({ "user-agent": "stacks-cli/9.0.0" }))
    ).toEqual({ variant: "cli" });
  });

  it.each([
    [
      "desktop Chrome",
      MAC_CHROME_UA,
      {
        browser: "Chrome",
        os: "macOS",
        deviceType: "desktop",
        deviceModel: "Macintosh",
        variant: "web",
      },
    ],
    [
      "desktop Firefox",
      WINDOWS_FIREFOX_UA,
      {
        browser: "Firefox",
        os: "Windows",
        deviceType: "desktop",
        deviceModel: undefined,
        variant: "web",
      },
    ],
    [
      "iPhone Safari",
      IPHONE_SAFARI_UA,
      {
        browser: "Mobile Safari",
        os: "iOS",
        deviceType: "mobile",
        deviceModel: "iPhone",
        variant: "web",
      },
    ],
    [
      "iPad Safari",
      IPAD_SAFARI_UA,
      {
        browser: "Mobile Safari",
        os: "iOS",
        deviceType: "tablet",
        deviceModel: "iPad",
        variant: "web",
      },
    ],
  ])("parses %s from the User-Agent alone", (_, userAgent, expected) => {
    expect(
      getUserAgentMetadata(new Headers({ "user-agent": userAgent }))
    ).toEqual(expected);
  });

  it("drops the placeholder K model from Chromium's reduced Android UA", () => {
    expect(
      getUserAgentMetadata(new Headers({ "user-agent": ANDROID_REDUCED_UA }))
    ).toEqual({
      browser: "Chrome",
      os: "Android",
      deviceType: "mobile",
      deviceModel: undefined,
      variant: "web",
    });
  });

  it("prefers client hints over the User-Agent", () => {
    expect(
      getUserAgentMetadata(
        new Headers({
          "user-agent": ANDROID_REDUCED_UA,
          "sec-ch-ua": '"Microsoft Edge";v="142", "Chromium";v="142"',
          "sec-ch-ua-platform": '"Android"',
          "sec-ch-ua-mobile": "?1",
          "sec-ch-ua-model": '"Pixel 9"',
        })
      )
    ).toEqual({
      browser: "Edge",
      os: "Android",
      deviceType: "mobile",
      deviceModel: "Pixel 9",
      variant: "web",
    });
  });

  it("uses the mobile hint when ua-parser-js can't tell the device type", () => {
    const metadata = getUserAgentMetadata(
      new Headers({ "sec-ch-ua-mobile": "?1" })
    );
    expect(metadata.variant).toEqual("web");
    if (metadata.variant === "web") {
      expect(metadata.deviceType).toBe("mobile");
    }
  });

  it("defaults to desktop with no headers", () => {
    expect(getUserAgentMetadata(new Headers())).toEqual({
      browser: undefined,
      os: undefined,
      deviceType: "desktop",
      deviceModel: undefined,
      variant: "web",
    });
  });
});

describe("getSessionMetadata", () => {
  it("adds Vercel's location headers, decoding the city", () => {
    expect(
      getSessionMetadata(
        new Headers({
          "user-agent": MAC_CHROME_UA,
          "x-vercel-ip-city": "S%C3%A3o%20Paulo",
          "x-vercel-ip-country": "BR",
        })
      )
    ).toEqual({
      browser: "Chrome",
      os: "macOS",
      deviceType: "desktop",
      deviceModel: "Macintosh",
      variant: "web",
      city: "São Paulo",
      country: "BR",
    });
  });

  it("falls back to Cloudflare's location headers", () => {
    expect(
      getSessionMetadata(
        new Headers({ "cf-ipcity": "Berkeley", "cf-ipcountry": "US" })
      )
    ).toMatchObject({ city: "Berkeley", country: "US" });
  });

  it("drops a city with a malformed escape", () => {
    expect(
      getSessionMetadata(new Headers({ "x-vercel-ip-city": "100%" })).city
    ).toBeUndefined();
  });

  it("strips control characters from a decoded city", () => {
    expect(
      getSessionMetadata(
        new Headers({ "x-vercel-ip-city": "Berkeley%1B%5D0%3B" })
      ).city
    ).toBe("Berkeley]0;");
  });

  it("strips control characters from the country", () => {
    expect(
      getSessionMetadata(new Headers({ "x-vercel-ip-country": "US\x9B" }))
        .country
    ).toBe("US");
  });

  it("leaves location undefined when no location headers are sent", () => {
    expect(getSessionMetadata(new Headers({ "user-agent": CLI_UA }))).toEqual({
      variant: "cli",
      os: "macOS",
      osVersion: "25.5.0",
      arch: "arm64",
      hostname: "Ben's MacBook Pro",
      cliVersion: "0.3.1",
      nodeVersion: "24.11.0",
      id: "01M7R4XRBQWKF2GTZEATAM1NXS",
      profile: "local",
      city: undefined,
      country: undefined,
    });
  });
});
