import { canUseDriveApi } from "#src/lib/google/drive-api.js";
import { getServiceAccountShareEmail } from "#src/lib/google/service-account.js";
import { type AccessOption } from "#v1/lib/route-responses/access-option.js";

/**
 * The ways to let the server read a private Google file, in the order we
 * recommend. Sharing is offered only when the service account can get a
 * token and, for Drive media, the Drive API can be used, since the server
 * downloads Drive media through it.
 */
export async function getGoogleAccessOptions({
  driveMedia,
}: {
  driveMedia: boolean;
}): Promise<AccessOption[]> {
  const email = await getServiceAccountShareEmail();
  const serviceAccountSharingEnabled =
    email !== null && (!driveMedia || (await canUseDriveApi()));
  return [
    ...(serviceAccountSharingEnabled
      ? [{ type: "share", provider: "google", principal: email } as const]
      : []),
    { type: "make-public", provider: "google" },
  ];
}

export function offersSharing(options: AccessOption[]): boolean {
  return options.some((option) => option.type === "share");
}
