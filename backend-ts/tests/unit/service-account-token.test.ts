import {
  DRIVE_READONLY_SCOPE,
  GoogleServiceAccountTokenProvider,
} from "#src/lib/google/service-account-token.js";
import { importSPKI, jwtVerify } from "jose";
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const CLIENT_EMAIL = "raven@example.iam.gserviceaccount.com";
const TOKEN_URI = "https://oauth2.example.com/token";
const MINUTE = 60 * 1000;

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

function tokenResponse(token: string, expiresInSeconds = 3600): Response {
  return Response.json({ access_token: token, expires_in: expiresInSeconds });
}

let now: number;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

function createProvider(key = privateKey) {
  return new GoogleServiceAccountTokenProvider({
    clientEmail: CLIENT_EMAIL,
    privateKey: key,
    scope: DRIVE_READONLY_SCOPE,
    tokenUri: TOKEN_URI,
    fetch: fetchMock,
    now: () => now,
  });
}

beforeEach(() => {
  now = Date.UTC(2026, 11, 3);
  fetchMock = vi.fn<typeof fetch>();
});

describe("GoogleServiceAccountTokenProvider", () => {
  it("exchanges a signed assertion for a token", async () => {
    fetchMock.mockResolvedValueOnce(tokenResponse("t1"));

    expect(await createProvider().getAccessToken()).toEqual({
      ok: true,
      token: "t1",
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(TOKEN_URI);
    const body = init!.body as URLSearchParams;
    expect(body.get("grant_type")).toBe(
      "urn:ietf:params:oauth:grant-type:jwt-bearer"
    );
    const { payload } = await jwtVerify(
      body.get("assertion")!,
      await importSPKI(publicKey, "RS256"),
      { currentDate: new Date(now) }
    );
    expect(payload).toMatchObject({
      iss: CLIENT_EMAIL,
      aud: TOKEN_URI,
      scope: DRIVE_READONLY_SCOPE,
    });
    expect(payload.exp! - payload.iat!).toBe(3600);
  });

  it("reuses the token until shortly before it expires", async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse("t1"))
      .mockResolvedValueOnce(tokenResponse("t2"));
    const provider = createProvider();

    await provider.getAccessToken();
    now += 54 * MINUTE;
    expect(await provider.getAccessToken()).toEqual({ ok: true, token: "t1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Within five minutes of expiry, it refreshes.
    now += 2 * MINUTE;
    expect(await provider.getAccessToken()).toEqual({ ok: true, token: "t2" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one refresh between concurrent callers", async () => {
    fetchMock.mockResolvedValueOnce(tokenResponse("t1"));
    const provider = createProvider();

    const results = await Promise.all([
      provider.getAccessToken(),
      provider.getAccessToken(),
      provider.getAccessToken(),
    ]);

    expect(results).toEqual(Array(3).fill({ ok: true, token: "t1" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes after invalidate", async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse("t1"))
      .mockResolvedValueOnce(tokenResponse("t2"));
    const provider = createProvider();

    await provider.getAccessToken();
    provider.invalidate();

    expect(await provider.getAccessToken()).toEqual({ ok: true, token: "t2" });
  });

  it.each([
    ["a 5xx", () => Promise.resolve(new Response(null, { status: 503 }))],
    ["a 429", () => Promise.resolve(new Response(null, { status: 429 }))],
    ["a network error", () => Promise.reject(new Error("ECONNRESET"))],
    [
      "an unexpected response",
      () => Promise.resolve(Response.json({ access_token: 1 })),
    ],
  ])("reports %s as retryable, and waits 30s to retry", async (_, fail) => {
    fetchMock.mockImplementationOnce(fail);
    const provider = createProvider();

    const result = await provider.getAccessToken();
    expect(result).toMatchObject({ ok: false, error: { retryable: true } });

    now += 29 * 1000;
    expect(await provider.getAccessToken()).toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(tokenResponse("t1"));
    now += 2 * 1000;
    expect(await provider.getAccessToken()).toEqual({ ok: true, token: "t1" });
  });

  it("reports a rejected key as not retryable, and waits 10 minutes", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { error: "invalid_grant", error_description: "Invalid JWT Signature." },
        { status: 400 }
      )
    );
    const provider = createProvider();

    const result = await provider.getAccessToken();
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({
        retryable: false,
        status: 400,
        googleError: {
          error: "invalid_grant",
          error_description: "Invalid JWT Signature.",
        },
        message: expect.stringContaining("invalid_grant") as string,
      }) as object,
    });

    now += 9 * MINUTE;
    await provider.getAccessToken();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(tokenResponse("t1"));
    now += 2 * MINUTE;
    expect(await provider.getAccessToken()).toEqual({ ok: true, token: "t1" });
  });

  it("reports a key it can't sign with, without calling Google", async () => {
    const result = await createProvider("not a key").getAccessToken();

    expect(result).toMatchObject({ ok: false, error: { retryable: false } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps returning a still-valid token while a refresh fails", async () => {
    fetchMock
      .mockResolvedValueOnce(tokenResponse("t1"))
      .mockResolvedValue(new Response(null, { status: 503 }));
    const provider = createProvider();
    await provider.getAccessToken();

    // Inside the refresh margin: the refresh fails, the token still works.
    now += 57 * MINUTE;
    expect(await provider.getAccessToken()).toEqual({ ok: true, token: "t1" });

    // Once it has actually expired, the failure is reported.
    now += 4 * MINUTE;
    expect(await provider.getAccessToken()).toMatchObject({ ok: false });
  });
});
