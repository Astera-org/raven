import {
  assertNoPlaceholderSecrets,
  type Config,
  ConfigError,
  initConfig,
} from "#src/config.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

let tempDir: string | null = null;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

describe("config defaults", () => {
  it("uses defaults for fallback-backed values when TOML contains empty strings", () => {
    tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
    const configPath = join(tempDir, "raven.toml");
    writeFileSync(
      configPath,
      `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "test"
SERVER_HOST = ""
SERVER_PORT = ""
SERVER_DEBUG = true
JWT_SECRET_KEY = ""
OUT_DIR = ""
IMG_DIR = ""
DATACITE_API = ""
DATACITE_NAME = ""
DATACITE_PASSWORD = ""
DATACITE_PREFIX = ""
DATACITE_PUBLISHER = ""
ORCID_CLIENT_ID = ""
ORCID_CLIENT_SECRET = ""
ORCID_USE_SANDBOX = false
GOOGLE_CLIENT_ID = ""
GOOGLE_CLIENT_SECRET = ""
AWS_S3_BUCKET_NAME = ""
AWS_ACCESS_KEY_ID = ""
AWS_SECRET_ACCESS_KEY = ""
AWS_REGION = ""
PDF_QUEUE_URL = ""
MAILGUN_API_KEY = ""
TEST_RECIPIENT_EMAIL_ADDRESS = ""
`
    );

    const cfg = initConfig(configPath);

    expect(cfg.DATABASE_URI).toBe("mysql://raven:raven@localhost:3306/raven");
    expect(cfg.SERVER_HOST).toBe("0.0.0.0");
    expect(cfg.SERVER_PORT).toBe(7001);
    expect(cfg.JWT_SECRET_KEY).toBe("dev-secret-key-change-in-production");
    expect(cfg.OUT_DIR).toBe("out/");
    expect(cfg.IMG_DIR).toBe("imgs/");
    expect(cfg.DATACITE_API).toBe("https://api.datacite.org/dois");
    expect(cfg.DATACITE_PUBLISHER).toBe(
      process.env.DATACITE_PUBLISHER || "The Stacks"
    );
    expect(cfg.AWS_REGION).toBe("us-west-2");
    expect(cfg.DATACITE_NAME).toBe("");
    expect(cfg.AWS_S3_ENDPOINT).toBe("");
    expect(cfg.AWS_S3_PUBLIC_ENDPOINT).toBe("");
    expect(cfg.AWS_S3_PUBLIC_BASE_URL).toBe("");
  });

  it("requires email verification unless turned off", () => {
    tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
    const configPath = join(tempDir, "raven.toml");
    const base = `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "test"
`;
    writeFileSync(configPath, base);
    expect(initConfig(configPath).REQUIRE_EMAIL_VERIFICATION).toBe(true);

    writeFileSync(configPath, `${base}REQUIRE_EMAIL_VERIFICATION = false\n`);
    expect(initConfig(configPath).REQUIRE_EMAIL_VERIFICATION).toBe(false);
  });

  it("falls back AWS_S3_PUBLIC_ENDPOINT to AWS_S3_ENDPOINT when unset", () => {
    tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
    const configPath = join(tempDir, "raven.toml");
    writeFileSync(
      configPath,
      `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "test"
AWS_S3_ENDPOINT = "http://garage:3900"
`
    );

    const cfg = initConfig(configPath);
    expect(cfg.AWS_S3_ENDPOINT).toBe("http://garage:3900");
    expect(cfg.AWS_S3_PUBLIC_ENDPOINT).toBe("http://garage:3900");
  });

  it("keeps AWS_S3_PUBLIC_ENDPOINT independent when explicitly set", () => {
    tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
    const configPath = join(tempDir, "raven.toml");
    writeFileSync(
      configPath,
      `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "test"
AWS_S3_ENDPOINT = "http://garage:3900"
AWS_S3_PUBLIC_ENDPOINT = "http://localhost:3900"
`
    );

    const cfg = initConfig(configPath);
    expect(cfg.AWS_S3_ENDPOINT).toBe("http://garage:3900");
    expect(cfg.AWS_S3_PUBLIC_ENDPOINT).toBe("http://localhost:3900");
  });

  it("reads AWS_S3_PUBLIC_BASE_URL without a trailing slash and independently of the endpoints", () => {
    tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
    const configPath = join(tempDir, "raven.toml");
    writeFileSync(
      configPath,
      `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "test"
AWS_S3_ENDPOINT = "http://localhost:3900"
AWS_S3_PUBLIC_BASE_URL = "http://raven-dev-media.web.localhost:3902/"
`
    );

    const cfg = initConfig(configPath);
    expect(cfg.AWS_S3_PUBLIC_BASE_URL).toBe(
      "http://raven-dev-media.web.localhost:3902"
    );
    expect(cfg.AWS_S3_PUBLIC_ENDPOINT).toBe("http://localhost:3900");
  });

  describe("MEDIA_MAX_BYTES", () => {
    const base = `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "test"
`;
    const defaultBytes = 350 * 1024 * 1024;

    function configWith(line: string) {
      tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
      const configPath = join(tempDir, "raven.toml");
      writeFileSync(configPath, `${base}${line}\n`);
      return initConfig(configPath);
    }

    it("keeps a positive value without warning", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(configWith("MEDIA_MAX_BYTES = 1024").MEDIA_MAX_BYTES).toBe(1024);
      expect(warn).not.toHaveBeenCalled();
    });

    it.each(["0", "-1", '"lots"'])(
      "warns and falls back to the default for %s",
      (value) => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(configWith(`MEDIA_MAX_BYTES = ${value}`).MEDIA_MAX_BYTES).toBe(
          defaultBytes
        );
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining("MEDIA_MAX_BYTES must be a positive number")
        );
      }
    );
  });
});

describe("OTLP settings", () => {
  const base = `
DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"
BASE_URL_WEB = "https://example.com/"
BASE_URL_API = "https://api.example.com/api/"
ENVIRONMENT = "test"
`;

  function configWith(lines = "") {
    tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
    const configPath = join(tempDir, "raven.toml");
    writeFileSync(configPath, `${base}${lines}\n`);
    return initConfig(configPath);
  }

  it("turns export off and names the service raven-backend when unset", () => {
    vi.stubEnv("OTLP_ENDPOINT", "");
    vi.stubEnv("OTLP_SERVICE_NAME", "");
    const cfg = configWith();
    expect(cfg.OTLP_ENDPOINT).toBe("");
    expect(cfg.OTLP_SERVICE_NAME).toBe("raven-backend");
  });

  it("reads both from TOML", () => {
    const cfg = configWith(
      `OTLP_ENDPOINT = "http://collector:4318"\nOTLP_SERVICE_NAME = "stacks-api"`
    );
    expect(cfg.OTLP_ENDPOINT).toBe("http://collector:4318");
    expect(cfg.OTLP_SERVICE_NAME).toBe("stacks-api");
  });

  it("lets environment variables override TOML", () => {
    vi.stubEnv("OTLP_ENDPOINT", "https://otel.example.com/otlp");
    vi.stubEnv("OTLP_SERVICE_NAME", "from-env");
    const cfg = configWith(`OTLP_SERVICE_NAME = "from-toml"`);
    expect(cfg.OTLP_ENDPOINT).toBe("https://otel.example.com/otlp");
    expect(cfg.OTLP_SERVICE_NAME).toBe("from-env");
  });

  it("drops trailing slashes from the base URL", () => {
    expect(
      configWith(`OTLP_ENDPOINT = "http://openobserve:5080/api/default/"`)
        .OTLP_ENDPOINT
    ).toBe("http://openobserve:5080/api/default");
  });

  it.each(["traces", "logs", "metrics"])(
    "warns and drops a /v1/%s left on the end",
    (signal) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(
        configWith(`OTLP_ENDPOINT = "http://collector:4318/v1/${signal}/"`)
          .OTLP_ENDPOINT
      ).toBe("http://collector:4318");
      expect(warn).toHaveBeenCalledWith(
        "OTLP_ENDPOINT is a base URL, so the /v1/... at its end is ignored; the server adds it."
      );
    }
  );

  it("sends all signals unless OTLP_SIGNALS narrows them", () => {
    vi.stubEnv("OTLP_SIGNALS", "");
    expect(configWith().OTLP_SIGNALS).toEqual(["traces", "logs", "metrics"]);
    vi.unstubAllEnvs();

    expect(
      configWith(`OTLP_SIGNALS = ["traces", "Logs"]`).OTLP_SIGNALS
    ).toEqual(["traces", "logs"]);

    vi.stubEnv("OTLP_SIGNALS", "metrics, traces");
    expect(configWith().OTLP_SIGNALS).toEqual(["metrics", "traces"]);
  });

  it("warns about and ignores signals it doesn't know, and repeats", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      configWith(`OTLP_SIGNALS = ["traces", "spans", "traces"]`).OTLP_SIGNALS
    ).toEqual(["traces"]);
    expect(warn).toHaveBeenCalledWith(
      "OTLP_SIGNALS takes traces, logs and metrics; ignoring spans."
    );
  });

  it("reads exporter headers, plain or URL-encoded", () => {
    vi.stubEnv("OTLP_HEADERS", "");
    expect(configWith().OTLP_HEADERS).toEqual({});
    vi.unstubAllEnvs();

    const cfg = configWith(
      `OTLP_HEADERS = "Authorization=Basic%20YWRtaW46cGFzcw==, stream-name=raven"`
    );
    expect(cfg.OTLP_HEADERS).toEqual({
      Authorization: "Basic YWRtaW46cGFzcw==",
      "stream-name": "raven",
    });
  });

  it("warns without echoing the value and skips header entries it can't read", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const cfg = configWith(
      `OTLP_HEADERS = "Authorization=Basic c2VjcmV0,not-a-pair"`
    );

    expect(cfg.OTLP_HEADERS).toEqual({
      Authorization: "Basic c2VjcmV0",
    });
    expect(warn).toHaveBeenCalledWith(
      "OTLP_HEADERS has entries that aren't key=value pairs; ignoring them."
    );
  });

  it.each(['"collector:4318"', '"ftp://collector/v1/traces"', '"not a url"'])(
    "warns without echoing the value and turns export off for %s",
    (value) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(configWith(`OTLP_ENDPOINT = ${value}`).OTLP_ENDPOINT).toBe("");
      expect(warn).toHaveBeenCalledWith(
        "OTLP_ENDPOINT must be an http or https URL; ignoring it."
      );
    }
  );
});

describe("LOG_SCRUB_SENSITIVE", () => {
  function configWith(lines: string) {
    tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
    const configPath = join(tempDir, "raven.toml");
    writeFileSync(
      configPath,
      `DATABASE_URI = "mysql://raven:raven@localhost:3306/raven"\n${lines}\n`
    );
    return initConfig(configPath);
  }

  it.each([
    ["staging", false, true],
    ["development", true, false],
    ["production", false, true],
    // A debug flag left on in production mustn't turn the scrub off.
    ["production", true, true],
  ])(
    "with ENVIRONMENT %s and SERVER_DEBUG %s, defaults to %s",
    (environment, debug, expected) => {
      const cfg = configWith(
        `ENVIRONMENT = "${environment}"\nSERVER_DEBUG = ${debug}`
      );
      expect(cfg.LOG_SCRUB_SENSITIVE).toBe(expected);
    }
  );

  it.each([
    ["off in staging", "staging", false, false],
    ["on in development", "development", true, true],
  ])("can be turned %s", (_, environment, debug, value) => {
    const cfg = configWith(
      `ENVIRONMENT = "${environment}"\nSERVER_DEBUG = ${debug}\nLOG_SCRUB_SENSITIVE = ${value}`
    );
    expect(cfg.LOG_SCRUB_SENSITIVE).toBe(value);
  });
});

describe("assertNoPlaceholderSecrets", () => {
  const realSecrets = {
    JWT_SECRET_KEY: "real-jwt-secret",
    BETTER_AUTH_SECRET: "real-better-auth-secret",
  };

  function configWith(overrides: Partial<Config>): Config {
    return {
      ENVIRONMENT: "production",
      ...realSecrets,
      ...overrides,
    } as Config;
  }

  it("accepts real secrets in production", () => {
    expect(() => assertNoPlaceholderSecrets(configWith({}))).not.toThrow();
  });

  it.each([
    ["JWT_SECRET_KEY", "dev-secret-key-change-in-production"],
    ["BETTER_AUTH_SECRET", "CHANGE_ME"],
  ] as const)("rejects the %s placeholder in production", (key, value) => {
    const cfg = configWith({ [key]: value });
    expect(() => assertNoPlaceholderSecrets(cfg)).toThrow(ConfigError);
    expect(() => assertNoPlaceholderSecrets(cfg)).toThrow(key);
  });

  it("allows placeholders outside production", () => {
    const cfg = configWith({
      ENVIRONMENT: "staging",
      JWT_SECRET_KEY: "dev-secret-key-change-in-production",
      BETTER_AUTH_SECRET: "CHANGE_ME",
    });
    expect(() => assertNoPlaceholderSecrets(cfg)).not.toThrow();
  });

  it("rejects the defaults applied when production leaves the secrets unset", () => {
    vi.stubEnv("ENVIRONMENT", "production");
    vi.stubEnv("JWT_SECRET_KEY", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    tempDir = mkdtempSync(join(tmpdir(), "raven-config-"));
    const configPath = join(tempDir, "raven.toml");
    writeFileSync(configPath, "");

    const cfg = initConfig(configPath);

    expect(() => assertNoPlaceholderSecrets(cfg)).toThrow(ConfigError);
  });
});
