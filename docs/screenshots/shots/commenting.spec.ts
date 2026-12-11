import { expect, test } from "@playwright/test";

import {
  COMMENTED_PASSAGE,
  COMMENTS_SLUG,
  PASSAGE_COMMENT_BODY,
} from "#src/data";
import { dates, relativeTimes } from "#src/dates";
import { shoot } from "#src/shoot";

// The passage comment is seeded once by shots/seed.setup.ts, so its thread
// is the only one beside the text.
test("passage comment", async ({ page }) => {
  await page.goto(`/publications/${COMMENTS_SLUG}`);
  const paragraph = page
    .locator("#publication-body p")
    .filter({ hasText: COMMENTED_PASSAGE });
  await paragraph.scrollIntoViewIfNeeded();
  await page
    .locator('[data-testid^="toggle-inline-comment-sheet-button-"]')
    .click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(PASSAGE_COMMENT_BODY)).toBeVisible();
  await shoot(page, "stacks/commenting--passage-comment", {
    hide: [dates(page), relativeTimes(page)],
  });
});
