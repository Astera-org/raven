import { getConfig } from "#src/config.js";
import {
  DRIVE_READONLY_SCOPE,
  GOOGLE_TOKEN_URI,
  GoogleServiceAccountTokenProvider,
  type ServiceAccountTokenProvider,
} from "./service-account-token.js";

/**
 * The backend's single service account token provider.
 *
 * `undefined` means it hasn't been built yet. `null` means no service account
 * is configured, which is a normal state for deployers who don't use private
 * Google Drive imports.
 */
let provider: ServiceAccountTokenProvider | null | undefined;

/**
 * Returns the shared token provider, or `null` when no service account is
 * configured. Built from config on first use, so the token cache is shared
 * by every caller in the process.
 */
export function getServiceAccountTokenProvider(): ServiceAccountTokenProvider | null {
  if (provider === undefined) {
    provider = createProviderFromConfig();
  }
  return provider;
}

/**
 * The address to share Google files with so Raven can read them, or null
 * when sharing wouldn't help: no service account is configured, or it can't
 * get a token right now.
 */
export async function getServiceAccountShareEmail(): Promise<string | null> {
  const serviceAccount = getServiceAccountTokenProvider();
  if (!serviceAccount) return null;
  const token = await serviceAccount.getAccessToken();
  return token.ok ? serviceAccount.clientEmail : null;
}

function createProviderFromConfig(): ServiceAccountTokenProvider | null {
  const config = getConfig();
  const key = config.GOOGLE_SERVICE_ACCOUNT_KEY_JSON;

  if (key === null) {
    return null;
  }

  const oauthOrigin =
    config.ENVIRONMENT === "production"
      ? ""
      : config.DEV_GOOGLE_OAUTH_ORIGIN_OVERRIDE;

  return new GoogleServiceAccountTokenProvider({
    clientEmail: key.client_email,
    privateKey: key.private_key,
    scope: DRIVE_READONLY_SCOPE,
    // Lets a local mock stand in for Google's token endpoint.
    tokenUri: oauthOrigin
      ? new URL("/token", oauthOrigin).toString()
      : GOOGLE_TOKEN_URI,
  });
}

/**
 * Replaces the shared provider in tests. Pass a fake to control what callers
 * get, or `null` to simulate an unconfigured service account.
 */
export function setServiceAccountTokenProviderForTests(
  replacement: ServiceAccountTokenProvider | null
): void {
  provider = replacement;
}

/** Forgets the shared provider so the next call rebuilds it from config. */
export function resetServiceAccountForTests(): void {
  provider = undefined;
}
