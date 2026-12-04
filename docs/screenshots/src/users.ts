import { expect, type PlaywrightWorkerArgs } from "@playwright/test";

import { newApiContext, signIn } from "./auth";
import { ADMIN, USER } from "./env";

/** Sets or clears the test user's ORCID iD as the admin. */
export async function setUserOrcid(
  playwright: PlaywrightWorkerArgs["playwright"],
  orcid: string | null
): Promise<void> {
  const admin = await newApiContext(playwright);
  try {
    await signIn(admin, ADMIN);
    const found = await admin.get(
      `/api/v1/admin/users?q=${encodeURIComponent(USER.username)}&perPage=100`
    );
    expect(found.ok(), await found.text()).toBe(true);
    const { items } = (await found.json()) as {
      items: { id: string; username: string }[];
    };
    const user = items.find((item) => item.username === USER.username);
    if (!user) throw new Error(`User "${USER.username}" not found`);

    const patched = await admin.patch(`/api/v1/admin/users/${user.id}`, {
      data: { orcid },
    });
    expect(patched.ok(), await patched.text()).toBe(true);
  } finally {
    await admin.dispose();
  }
}
