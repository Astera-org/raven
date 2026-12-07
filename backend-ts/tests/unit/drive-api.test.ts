import {
  canUseDriveApi,
  classifyDriveApiFailure,
  markDriveApiDisabled,
} from "#src/lib/google/drive-api.js";
import { setServiceAccountTokenProviderForTests } from "#src/lib/google/service-account.js";
import { describe, expect, it } from "vitest";
import {
  driveErrorResponse,
  useFakeServiceAccount,
} from "./helpers/fake-service-account.js";

describe("classifyDriveApiFailure", () => {
  it("treats 404 as not shared", async () => {
    expect(
      await classifyDriveApiFailure(new Response(null, { status: 404 }))
    ).toBe("not-shared");
  });

  it.each([
    [["accessNotConfigured"], [], "api-disabled"],
    [[], ["SERVICE_DISABLED"], "api-disabled"],
    [["userRateLimitExceeded"], [], "rate-limited"],
    [["rateLimitExceeded"], [], "rate-limited"],
    [["cannotDownloadFile"], [], "not-downloadable"],
    [["fileNotDownloadable"], [], "not-downloadable"],
    [["downloadQuotaExceeded"], [], "quota-exceeded"],
    [["insufficientFilePermissions"], [], "not-shared"],
    [[], [], "not-shared"],
  ])(
    "classifies a 403 with reasons %j %j as %s",
    async (reasons, details, expected) => {
      expect(
        await classifyDriveApiFailure(driveErrorResponse(403, reasons, details))
      ).toBe(expected);
    }
  );

  it("treats a 403 without a JSON body as not shared", async () => {
    expect(
      await classifyDriveApiFailure(new Response("Forbidden", { status: 403 }))
    ).toBe("not-shared");
  });

  it("treats 429 as rate-limited", async () => {
    expect(
      await classifyDriveApiFailure(new Response(null, { status: 429 }))
    ).toBe("rate-limited");
  });

  it("leaves other failures to the caller", async () => {
    expect(
      await classifyDriveApiFailure(new Response(null, { status: 503 }))
    ).toBeNull();
  });
});

describe("canUseDriveApi", () => {
  const serviceAccount = useFakeServiceAccount();

  it("is true when the service account can get a token", async () => {
    expect(await canUseDriveApi()).toBe(true);
  });

  it("is false without a service account", async () => {
    setServiceAccountTokenProviderForTests(null);
    expect(await canUseDriveApi()).toBe(false);
  });

  it("is false when no token can be obtained", async () => {
    serviceAccount.tokenOk = false;
    expect(await canUseDriveApi()).toBe(false);
  });

  it("is false after the API was found disabled", async () => {
    markDriveApiDisabled();
    expect(await canUseDriveApi()).toBe(false);
  });
});
