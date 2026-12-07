import { createGoogleAuthFetch } from "#src/lib/google/google-auth-fetch.js";
import {
  type AccessTokenResult,
  type ServiceAccountTokenFailure,
  type ServiceAccountTokenProvider,
} from "#src/lib/google/service-account-token.js";
import { logger } from "#src/lib/logger.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DOC_URL = "https://docs.google.com/document/d/abc/export?format=html";

function fakeProvider(...results: AccessTokenResult[]) {
  const getAccessToken = vi.fn<() => Promise<AccessTokenResult>>();
  for (const result of results) getAccessToken.mockResolvedValueOnce(result);
  return {
    clientEmail: "raven@example.iam.gserviceaccount.com",
    getAccessToken,
    invalidate: vi.fn(),
  } satisfies ServiceAccountTokenProvider;
}

const token = (value: string): AccessTokenResult => ({
  ok: true,
  token: value,
});
const failure = (retryable: boolean): ServiceAccountTokenFailure => ({
  retryable,
  message: "Token endpoint failed",
});

let baseFetch: ReturnType<typeof vi.fn<typeof fetch>>;

/** The Authorization header of each request baseFetch received. */
function sentAuthorization(): (string | null)[] {
  return baseFetch.mock.calls.map(([input]) =>
    (input as Request).headers.get("Authorization")
  );
}

beforeEach(() => {
  baseFetch = vi.fn<typeof fetch>(async () => new Response("ok"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createGoogleAuthFetch", () => {
  it("passes requests through untouched without a service account", async () => {
    const authFetch = createGoogleAuthFetch({
      serviceAccount: null,
      baseFetch,
    });

    await authFetch(DOC_URL);

    expect(authFetch).toBe(baseFetch);
    expect(baseFetch).toHaveBeenCalledWith(DOC_URL);
  });

  it("adds the token for Google hosts", async () => {
    const authFetch = createGoogleAuthFetch({
      serviceAccount: fakeProvider(token("t1")),
      baseFetch,
    });

    await authFetch(DOC_URL);

    expect(sentAuthorization()).toEqual(["Bearer t1"]);
  });

  it.each([
    "https://example.com/image.png",
    // Drive's website ignores the token.
    "https://drive.google.com/uc?export=download&id=abc",
    // Serves content anyone can publish.
    "https://lh3.googleusercontent.com/image.png",
    "https://script.googleusercontent.com/macros/echo",
    "http://localhost:4322/document/d/abc/export",
    // Accepted hosts, but plain HTTP would expose the token in transit.
    "http://docs.google.com/document/d/abc/export?format=html",
    "http://www.googleapis.com/drive/v3/files/abc",
    "https://docs.google.com:8443/document/d/abc/export?format=html",
  ])("never sends the token to %s", async (url) => {
    const serviceAccount = fakeProvider(token("t1"));
    const authFetch = createGoogleAuthFetch({ serviceAccount, baseFetch });

    await authFetch(url);

    expect(sentAuthorization()).toEqual([null]);
    expect(serviceAccount.getAccessToken).not.toHaveBeenCalled();
  });

  it("sends the request without a token when none can be obtained", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    const authFetch = createGoogleAuthFetch({
      serviceAccount: fakeProvider({ ok: false, error: failure(true) }),
      baseFetch,
    });

    const res = await authFetch(DOC_URL);

    expect(await res.text()).toBe("ok");
    expect(sentAuthorization()).toEqual([null]);
  });

  it("logs each token failure once, as an error when it needs a config fix", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const error = vi.spyOn(logger, "error").mockImplementation(() => {});
    const transient = failure(true);
    const permanent = failure(false);
    const authFetch = createGoogleAuthFetch({
      serviceAccount: fakeProvider(
        { ok: false, error: transient },
        { ok: false, error: transient },
        { ok: false, error: permanent }
      ),
      baseFetch,
    });

    await authFetch(DOC_URL);
    await authFetch(DOC_URL);
    await authFetch(DOC_URL);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("retries a 401 once with a fresh token, keeping the body", async () => {
    baseFetch
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response("ok"));
    const serviceAccount = fakeProvider(token("stale"), token("fresh"));
    const authFetch = createGoogleAuthFetch({ serviceAccount, baseFetch });

    const res = await authFetch(DOC_URL, { method: "POST", body: "payload" });

    expect(res.status).toBe(200);
    expect(serviceAccount.invalidate).toHaveBeenCalledOnce();
    expect(sentAuthorization()).toEqual(["Bearer stale", "Bearer fresh"]);
    expect(await (baseFetch.mock.calls[1]![0] as Request).text()).toBe(
      "payload"
    );
  });

  it("retries a 401 without a token when a fresh one can't be obtained", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    baseFetch
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response("ok"));
    const authFetch = createGoogleAuthFetch({
      serviceAccount: fakeProvider(token("stale"), {
        ok: false,
        error: failure(true),
      }),
      baseFetch,
    });

    await authFetch(DOC_URL);

    expect(sentAuthorization()).toEqual(["Bearer stale", null]);
  });

  it("returns other failures as they are, without retrying", async () => {
    baseFetch.mockResolvedValueOnce(new Response(null, { status: 403 }));
    const serviceAccount = fakeProvider(token("t1"));
    const authFetch = createGoogleAuthFetch({ serviceAccount, baseFetch });

    const res = await authFetch(DOC_URL);

    expect(res.status).toBe(403);
    expect(baseFetch).toHaveBeenCalledOnce();
    expect(serviceAccount.invalidate).not.toHaveBeenCalled();
  });
});
