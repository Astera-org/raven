import { resetDriveApiStateForTests } from "#src/lib/google/drive-api.js";
import { type ServiceAccountTokenProvider } from "#src/lib/google/service-account-token.js";
import {
  resetServiceAccountForTests,
  setServiceAccountTokenProviderForTests,
} from "#src/lib/google/service-account.js";
import { afterEach, beforeEach } from "vitest";

export const SERVICE_ACCOUNT_EMAIL = "raven@example.iam.gserviceaccount.com";
export const SERVICE_ACCOUNT_TOKEN = "test-token";

/**
 * Installs a fake service account for each test in the calling file. Set
 * `tokenOk` to false to make it fail to get a token.
 */
export function useFakeServiceAccount(): { tokenOk: boolean } {
  const state = { tokenOk: true };
  const provider: ServiceAccountTokenProvider = {
    clientEmail: SERVICE_ACCOUNT_EMAIL,
    getAccessToken: async () =>
      state.tokenOk
        ? { ok: true, token: SERVICE_ACCOUNT_TOKEN }
        : {
            ok: false,
            error: { retryable: true, message: "Token endpoint unreachable" },
          },
    invalidate: () => {},
  };

  beforeEach(() => {
    state.tokenOk = true;
    setServiceAccountTokenProviderForTests(provider);
  });
  afterEach(() => {
    resetDriveApiStateForTests();
    resetServiceAccountForTests();
  });

  return state;
}

/** A Drive API error response, with reasons where Google puts them. */
export function driveErrorResponse(
  status: number,
  reasons: string[] = [],
  details: string[] = []
): Response {
  return Response.json(
    {
      error: {
        code: status,
        errors: reasons.map((reason) => ({ reason })),
        details: details.map((reason) => ({ reason })),
      },
    },
    { status }
  );
}
