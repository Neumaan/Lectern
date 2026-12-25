import { expect, test } from "vitest";
import { clerkBrowserFixture } from "./clerk-browser.ts";

test("the browser fixture signs in only the approved tester with the fixture code", async () => {
  const { clerk, calls } = clerkBrowserFixture();
  const signIn = clerk.client.signIn;
  await expect(signIn.create({ strategy: "email_code", identifier: "someone@lectern.test" })).rejects.toEqual({
    errors: [{ code: "form_identifier_not_found" }],
  });
  const attempt = await signIn.create({ strategy: "email_code", identifier: "tester@lectern.test" });
  await expect(attempt.attemptFirstFactor({ strategy: "email_code", code: "000000" })).rejects.toEqual({
    errors: [{ code: "form_code_incorrect" }],
  });
  expect(await attempt.attemptFirstFactor({ strategy: "email_code", code: "424242" })).toEqual({
    status: "complete",
    createdSessionId: "sess_fixture",
  });
  expect(clerk.session).toBeNull();
  await clerk.setActive({ session: "sess_fixture" });
  expect(await clerk.session?.getToken()).toBe("browser-session");
  expect(calls).toHaveLength(5);
});
