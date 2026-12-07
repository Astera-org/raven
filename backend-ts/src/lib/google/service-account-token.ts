import { importPKCS8, SignJWT } from "jose";

export const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
export const DRIVE_READONLY_SCOPE =
  "https://www.googleapis.com/auth/drive.readonly";

/** Refresh this long before the token actually expires. */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
/** After a transient failure (network, 429, 5xx), wait this long before trying again. */
const TRANSIENT_COOLDOWN_MS = 30 * 1000;
/** After a permanent failure (bad key, disabled account), wait this long before trying again. */
const PERMANENT_COOLDOWN_MS = 10 * 60 * 1000;
/** Give up on the token endpoint after this long. */
const REQUEST_TIMEOUT_MS = 10 * 1000;
/** Lifetime of the signed JWT assertion. Google rejects anything over an hour. */
const ASSERTION_LIFETIME_S = 60 * 60;

type SigningKey = Awaited<ReturnType<typeof importPKCS8>>;

export type GoogleOAuthError = {
  error: string;
  error_description?: string;
};

/**
 * Why an access token couldn't be obtained.
 *
 * `retryable` is true for failures that may clear up on their own (network
 * errors, timeouts, 429, 5xx, a malformed response) and false for ones that
 * need someone to fix the configuration (bad key, disabled or deleted
 * account, clock skew, any other 4xx).
 *
 * This is data to branch on, not something to throw.
 */
export type ServiceAccountTokenFailure = {
  retryable: boolean;
  message: string;
  status?: number;
  googleError?: GoogleOAuthError;
  cause?: unknown;
};

export type AccessTokenResult =
  | { ok: true; token: string }
  | { ok: false; error: ServiceAccountTokenFailure };

export interface ServiceAccountTokenProvider {
  /** The address Google resources must be shared with. */
  readonly clientEmail: string;
  /** Returns a valid access token, or the reason one couldn't be obtained. Never throws. */
  getAccessToken(): Promise<AccessTokenResult>;
  /** Drops the cached token, e.g. after Google rejects it with a 401. */
  invalidate(): void;
}

export type GoogleServiceAccountTokenProviderOptions = {
  clientEmail: string;
  privateKey: string;
  scope: string;
  /** Defaults to Google's token endpoint. Overridden in integration tests. */
  tokenUri?: string;
  /** Defaults to the global fetch. Overridden in unit tests. */
  fetch?: typeof fetch;
  /** Defaults to Date.now. Overridden in unit tests. */
  now?: () => number;
};

type Result<T> =
  { ok: true; value: T } | { ok: false; error: ServiceAccountTokenFailure };

type CachedToken = { token: string; expiresAt: number };
type RecentFailure = {
  error: ServiceAccountTokenFailure;
  retryNotBefore: number;
};

function fail(error: ServiceAccountTokenFailure): {
  ok: false;
  error: ServiceAccountTokenFailure;
} {
  return { ok: false, error };
}

/**
 * Gets and caches access tokens for a Google service account using the
 * OAuth 2.0 JWT bearer grant.
 *
 * Tokens are cached until shortly before they expire, and concurrent callers
 * share a single refresh. After a failed refresh, a still-valid cached token
 * keeps being returned until it actually expires, and further refreshes are
 * held off for a cooldown period so a broken setup doesn't hit Google on
 * every call.
 *
 * Nothing in this class throws to its callers, and it never logs. Callers
 * decide how to report failures, using `ServiceAccountTokenFailure.retryable`.
 */
export class GoogleServiceAccountTokenProvider implements ServiceAccountTokenProvider {
  readonly clientEmail: string;

  private readonly privateKey: string;
  private readonly scope: string;
  private readonly tokenUri: string;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;

  private signingKey: Promise<SigningKey> | null = null;
  private cached: CachedToken | null = null;
  private recentFailure: RecentFailure | null = null;
  private inFlight: Promise<AccessTokenResult> | null = null;

  constructor(options: GoogleServiceAccountTokenProviderOptions) {
    this.clientEmail = options.clientEmail;
    this.privateKey = options.privateKey;
    this.scope = options.scope;
    this.tokenUri = options.tokenUri ?? GOOGLE_TOKEN_URI;
    // Wrapped so the global fetch is never called with `this` set to the provider.
    this.fetchFn = options.fetch ?? ((input, init) => fetch(input, init));
    this.now = options.now ?? Date.now;
  }

  async getAccessToken(): Promise<AccessTokenResult> {
    const now = this.now();

    if (this.cached && now < this.cached.expiresAt - REFRESH_MARGIN_MS) {
      return { ok: true, token: this.cached.token };
    }

    if (this.recentFailure && now < this.recentFailure.retryNotBefore) {
      return this.validTokenOr(this.recentFailure.error);
    }

    // refresh() never rejects, so the shared promise always resolves to a result.
    this.inFlight ??= this.refresh().finally(() => {
      this.inFlight = null;
    });

    const result = await this.inFlight;
    return result.ok ? result : this.validTokenOr(result.error);
  }

  invalidate(): void {
    this.cached = null;
  }

  /**
   * Returns the cached token if it hasn't actually expired (it may be inside
   * the refresh margin), otherwise clears it and returns the failure.
   */
  private validTokenOr(error: ServiceAccountTokenFailure): AccessTokenResult {
    if (this.cached && this.now() < this.cached.expiresAt) {
      return { ok: true, token: this.cached.token };
    }
    this.cached = null;
    return fail(error);
  }

  private async refresh(): Promise<AccessTokenResult> {
    let result: Result<CachedToken>;
    try {
      result = await this.requestToken();
    } catch (e) {
      // requestToken() handles everything it expects to fail. This is a backstop.
      result = fail({
        retryable: false,
        message: "Unexpected error getting a service account access token",
        cause: e,
      });
    }

    if (result.ok) {
      this.cached = result.value;
      this.recentFailure = null;
      return { ok: true, token: result.value.token };
    }

    this.recentFailure = {
      error: result.error,
      retryNotBefore:
        this.now() +
        (result.error.retryable
          ? TRANSIENT_COOLDOWN_MS
          : PERMANENT_COOLDOWN_MS),
    };
    return result;
  }

  private async requestToken(): Promise<Result<CachedToken>> {
    const assertion = await this.signAssertion();
    if (!assertion.ok) {
      return assertion;
    }

    let res: Response;
    try {
      res = await this.fetchFn(this.tokenUri, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion: assertion.value,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      return fail({
        retryable: true,
        message: "Could not reach the Google token endpoint",
        cause: e,
      });
    }

    if (!res.ok) {
      const googleError = await readGoogleError(res);
      const detail = googleError
        ? `: ${googleError.error}${googleError.error_description ? ` (${googleError.error_description})` : ""}`
        : "";
      return fail({
        retryable: res.status === 429 || res.status >= 500,
        message: `Google token endpoint returned ${res.status}${detail}`,
        status: res.status,
        googleError,
      });
    }

    const body: unknown = await res.json().catch(() => null);
    if (
      !isObject(body) ||
      typeof body.access_token !== "string" ||
      typeof body.expires_in !== "number" ||
      body.expires_in <= 0
    ) {
      return fail({
        retryable: true,
        message: "Google token endpoint returned an unexpected response",
        status: res.status,
      });
    }

    return {
      ok: true,
      value: {
        token: body.access_token,
        expiresAt: this.now() + body.expires_in * 1000,
      },
    };
  }

  private async signAssertion(): Promise<Result<string>> {
    // Imported once. A bad key can't recover without a config change, so a
    // rejected import stays cached.
    this.signingKey ??= importPKCS8(this.privateKey, "RS256");

    try {
      const key = await this.signingKey;
      const issuedAt = Math.floor(this.now() / 1000);
      const jwt = await new SignJWT({ scope: this.scope })
        .setProtectedHeader({ alg: "RS256", typ: "JWT" })
        .setIssuer(this.clientEmail)
        .setAudience(this.tokenUri)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + ASSERTION_LIFETIME_S)
        .sign(key);
      return { ok: true, value: jwt };
    } catch (e) {
      return fail({
        retryable: false,
        message:
          "Could not sign the service account assertion. Check the private key.",
        cause: e,
      });
    }
  }
}

async function readGoogleError(
  res: Response
): Promise<GoogleOAuthError | undefined> {
  const body: unknown = await res.json().catch(() => null);
  if (!isObject(body) || typeof body.error !== "string") {
    return undefined;
  }
  return {
    error: body.error,
    error_description:
      typeof body.error_description === "string"
        ? body.error_description
        : undefined,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
