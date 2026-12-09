import { expect, test } from "@playwright/test";

import { UNSHARED_DOC_URL } from "#src/data";
import { fakeImportAccount } from "#src/import-account";
import { importForm } from "#src/publications";
import { shoot } from "#src/shoot";

test("import of an unshared doc", async ({ page }) => {
  await fakeImportAccount(page);
  await page.goto("/publications/new");
  const { form, panel } = importForm(page);
  await form.getByLabel("Google Docs URL").fill(UNSHARED_DOC_URL);
  await form.getByRole("button", { name: "Import" }).click();
  await expect(
    panel.getByText("We couldn't import that Google Doc")
  ).toBeVisible();
  await shoot(page, "stacks/troubleshooting--import-not-shared", {
    target: panel,
  });
});
