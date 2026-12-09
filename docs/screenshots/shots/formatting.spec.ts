import { expect, test } from "@playwright/test";

import { fakeImportAccount, IMPORT_ACCOUNT } from "#src/import-account";
import { importForm } from "#src/publications";
import { shoot } from "#src/shoot";

test("share with the import account", async ({ page }) => {
  await fakeImportAccount(page);
  await page.goto("/publications/new");
  const { form, panel } = importForm(page);
  await expect(form.getByRole("button", { name: "Import" })).toBeVisible();
  await expect(panel.getByText(IMPORT_ACCOUNT)).toBeVisible();
  await shoot(page, "stacks/formatting--share-with-import-account", {
    target: panel,
  });
});
