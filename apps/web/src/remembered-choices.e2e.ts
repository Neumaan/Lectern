import { expect } from "@playwright/test";
import { fixtureCodes, newCustomer } from "../../../tests/fakes/clerk-frontend-api.ts";
import { workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { enterCode, requestCode, test } from "../tests/sign-in-e2e-helpers.ts";

for (const method of ["email", "google"] as const) {
  test(`a public annual plan survives ${method} sign-up on the workspace host`, async ({
    page,
    context,
    frontendApi,
  }) => {
    frontendApi.useGoogleOutcome("new");
    await page.goto("/onboarding/choose?plan=starter&interval=annual&redirect=https://evil.example");
    await expect(page).toHaveURL(`${workspaceOrigin}/sign-up`);
    const remembered = (await context.cookies()).find((cookie) => cookie.name === "app_choices");
    expect(remembered).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
    expect(remembered?.domain.startsWith(".")).toBe(false);
    if (method === "email") {
      await requestCode(page, newCustomer);
      await enterCode(page, fixtureCodes.valid);
    } else {
      await page.getByRole("button", { name: "Continue with Google" }).click();
    }
    await expect(page).toHaveURL(`${workspaceOrigin}/app`);
    await expect(page.getByRole("radio", { name: /Starter/ })).toBeChecked();
    await expect(page.getByRole("combobox", { name: "Billing interval" })).toHaveValue("12");
  });
}

test("an expired remembered choice is explained and never silently selected", async ({
  page,
  context,
  frontendApi,
}) => {
  expect(frontendApi.calls).toEqual([]);
  await page.goto("/onboarding/choose?plan=starter&interval=annual");
  const cookie = (await context.cookies()).find((item) => item.name === "app_choices");
  if (!cookie) throw new Error("Expected the workspace remembered choice cookie.");
  const value = new URLSearchParams(cookie.value);
  value.set("createdAt", "0");
  await context.addCookies([{ ...cookie, value: value.toString() }]);
  await requestCode(page, newCustomer);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  await expect(page.getByText("Your remembered choices expired. Choose again to continue.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Starter/ })).not.toBeChecked();
});
