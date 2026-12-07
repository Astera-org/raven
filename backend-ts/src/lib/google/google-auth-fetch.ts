import { logger } from "#src/lib/logger.js";
import type {
  ServiceAccountTokenFailure,
  ServiceAccountTokenProvider,
} from "./service-account-token.js";

/**
 * The exact hostnames that get the service account's bearer token: Docs
 * exports and the Drive API, which is how Drive links are read. Drive's
 * website ignores the token, and `*.googleusercontent.com` serves content
 * anyone can publish, so neither gets it.
 */
export const BEARER_TOKEN_HOSTS = ["docs.google.com", "www.googleapis.com"];

export type GoogleAuthFetchOptions = {
  /** The service account to authenticate as, or `null` when none is configured. */
  serviceAccount: ServiceAccountTokenProvider | null;
  /**
   * Hostnames that get the bearer token, e.g. `["docs.google.com"]`. Every
   * other request is passed through untouched, which includes requests sent to
   * a dev origin override, since its host won't match.
   */
  authHosts?: readonly string[];
  /** Defaults to the global fetch. Overridden in unit tests. */
  baseFetch?: typeof fetch;
};

/**
 * Returns a fetch that authenticates requests to Google as the service
 * account, for passing to code that shouldn't know about auth (such as the
 * Google Docs importer).
 *
 * - Requests to `authHosts` get `Authorization: Bearer <token>`. Public
 *   resources still work with the token attached.
 * - If no token can be obtained, the request is sent without one, so public
 *   resources keep working. The failure is logged once per wrapper.
 * - If Google rejects the token with a 401, the cached token is dropped and
 *   the request is retried once with a fresh token, or without one if a fresh
 *   token can't be obtained.
 *
 * The token is never sent to another host. Node's fetch drops the
 * `Authorization` header when a redirect leaves the original origin.
 */
export function createGoogleAuthFetch(
  options: GoogleAuthFetchOptions
): typeof fetch {
  const { serviceAccount, authHosts = BEARER_TOKEN_HOSTS } = options;
  // Wrapped so the global fetch is never called with an unexpected `this`.
  const baseFetch: typeof fetch =
    options.baseFetch ?? ((input, init) => fetch(input, init));

  if (serviceAccount === null) {
    return baseFetch;
  }

  // The provider returns the same failure object for the whole cooldown
  // period, so this logs each distinct failure once instead of on every request.
  const reported = new WeakSet<ServiceAccountTokenFailure>();
  const report = (failure: ServiceAccountTokenFailure) => {
    if (reported.has(failure)) {
      return;
    }
    reported.add(failure);

    const details = {
      clientEmail: serviceAccount.clientEmail,
      status: failure.status,
      googleError: failure.googleError,
      cause: failure.cause,
    };
    const message = `Google service account token unavailable, falling back to unauthenticated fetch: ${failure.message}`;

    if (failure.retryable) {
      logger.warn(details, message);
    } else {
      // Not retryable means the deployment's configuration needs fixing.
      logger.error(details, message);
    }
  };

  return async (input, init) => {
    const request = new Request(input, init);

    const requestUrl = new URL(request.url);
    if (
      requestUrl.protocol !== "https:" ||
      requestUrl.port !== "" ||
      !authHosts.includes(requestUrl.hostname)
    ) {
      return baseFetch(request);
    }

    const token = await serviceAccount.getAccessToken();
    if (!token.ok) {
      report(token.error);
      return baseFetch(request);
    }

    // Kept unsent so the request (including any body) can be retried.
    const retryRequest = request.clone();

    const res = await baseFetch(withBearer(request, token.token));
    if (res.status !== 401) {
      return res;
    }

    // Google rejected the token itself, so the cached one is no good.
    serviceAccount.invalidate();
    await res.body?.cancel();

    const freshToken = await serviceAccount.getAccessToken();
    if (!freshToken.ok) {
      report(freshToken.error);
      return baseFetch(retryRequest);
    }

    return baseFetch(withBearer(retryRequest, freshToken.token));
  };
}

function withBearer(request: Request, token: string): Request {
  const headers = new Headers(request.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return new Request(request, { headers });
}
