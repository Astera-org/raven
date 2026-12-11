import { expect, test } from "@playwright/test";

import { PUB_TYPE_TAG, PUBLICATION_SLUG } from "#src/data";
import { dates } from "#src/dates";
import { addMarkers } from "#src/markers";
import { shoot } from "#src/shoot";

// The numbers match the list under the figure in
// docs/thestacks/read/reading-a-publication.md. Keep the two in step.
test("publication page overview", async ({ page }) => {
  await page.goto(`/publications/${PUBLICATION_SLUG}`);
  // The first h1 is the compact header that appears once the page scrolls.
  const title = page.getByRole("heading", { level: 1 }).nth(1);
  await expect(title).toBeVisible();

  await addMarkers(page, [
    page.getByRole("link", { name: PUB_TYPE_TAG, exact: true }),
    title,
    page.getByRole("heading", { name: "Purpose" }),
    page.getByRole("navigation", { name: "Table of contents" }),
    page.getByRole("button", { name: /^Version/ }),
  ]);
  await shoot(page, "stacks/reading-a-publication--overview", {
    hide: [dates(page)],
  });
});
