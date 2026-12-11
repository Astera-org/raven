import { expect, test } from "@playwright/test";

import { IMPORT_ISSUES_SLUG } from "#src/data";
import { editPagePath } from "#src/publications";
import { shoot } from "#src/shoot";

// The /edit page's header is fixed, so it would be drawn over the sections.
const EDIT_PAGE_HEADER = "div.fixed.top-0";

test.beforeEach(async ({ page }) => {
  await page.goto(await editPagePath(page.request, IMPORT_ISSUES_SLUG));
});

test("figures", async ({ page }) => {
  const section = page.getByRole("region", { name: "Figures" });
  await expect(
    section.getByRole("list", { name: "Figures that need fixing" })
  ).toBeVisible();
  await expect(section.getByText("Upload failed").first()).toBeVisible();
  await shoot(page, "stacks/edit-page--figures", {
    target: section,
    hide: [EDIT_PAGE_HEADER],
  });
});

test("import issues", async ({ page }) => {
  const section = page.getByRole("region", { name: "Import issues" });
  await expect(
    section.getByRole("list", { name: "Import errors" })
  ).toBeVisible();
  await shoot(page, "stacks/edit-page--import-issues", {
    target: section,
    hide: [EDIT_PAGE_HEADER],
  });
});
