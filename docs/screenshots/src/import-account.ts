import type { Page, Route } from "@playwright/test";

/**
 * The fake service account address the shots show. The backend has no
 * service account, so it reads Drive media through the public URLs; only the
 * browser is told about this one.
 */
export const IMPORT_ACCOUNT = "import-account@example.iam.gserviceaccount.com";

const SHARE = {
  type: "share",
  provider: "google",
  principal: IMPORT_ACCOUNT,
} as const;
const MAKE_PUBLIC = { type: "make-public", provider: "google" } as const;

/** Matches the server's message when it could have offered sharing. */
const NOT_FOUND_OR_NOT_SHARED_MESSAGE =
  "The Google document wasn't found, or isn't shared with our service " +
  "account. Check the link, then share the document with the service " +
  "account or make it public, and try again.";

interface ImportersResponse {
  providers: { id: string; access: unknown[] }[];
}

/**
 * Makes The Stacks offer sharing with IMPORT_ACCOUNT: in what can be imported
 * (`GET /importers`), and in the error for a Google Doc that can't be found.
 */
export async function fakeImportAccount(page: Page): Promise<void> {
  await page.route("**/api/v1/importers", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as ImportersResponse;
    for (const provider of body.providers) {
      if (provider.id === "google") provider.access = [SHARE, MAKE_PUBLIC];
    }
    await route.fulfill({ response, json: body });
  });

  await page.route("**/api/v1/imports", async (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const response = await route.fetch();
    if (response.status() !== 404) return route.fulfill({ response });
    await route.fulfill({
      response,
      json: {
        type: "application_error",
        errors: {
          source: {
            message: NOT_FOUND_OR_NOT_SHARED_MESSAGE,
            resolutions: [SHARE, MAKE_PUBLIC],
          },
        },
      },
    });
  });
}
