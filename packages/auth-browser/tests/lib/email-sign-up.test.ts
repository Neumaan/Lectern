// @vitest-environment jsdom
// The provider's browser client only sends requests where it finds a DOM.
import { afterEach, expect, test } from "vitest";
import { frontendClerkToken } from "../../../../tests/fakes/clerk.ts";
import * as fake from "../../../../tests/fakes/clerk-frontend-api.ts";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import { clearLeftoverTimers } from "../../../../tests/fakes/leftover-timers.ts";
import { createClerkSignIn } from "../../index.ts";

const fetchHarness = createFetchHarness();
clearLeftoverTimers();

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

test("refuses every address the instance will not register, then registers the new customer", async () => {
  const api = fake.createClerkFrontendApi(window.location.origin);
  fetchHarness.respondWith((input, init) => api.respond(new Request(input, init)));
  fetchHarness.install();
  const callback = `${window.location.origin}/sign-in/google`;
  const { signUp } = createClerkSignIn(`pk_test_${btoa("clerk.lectern.test$")}`, callback, { deadlineMs: 4000 });
  expect(await signUp.resend()).toBe("unavailable");
  expect(await signUp.verify(fake.fixtureCodes.valid)).toEqual({ kind: "unavailable" });
  expect(await signUp.start("someone@lectern.test")).toBe("refused");
  expect(await signUp.start(fake.approvedTester)).toBe("refused");
  expect(await signUp.start(fake.unreachableTester)).toBe("unavailable");

  expect(await signUp.start(fake.newCustomer)).toBe("code-sent");
  expect(await signUp.verify("000000")).toEqual({ kind: "incorrect" });
  expect(await signUp.verify(fake.fixtureCodes.expired)).toEqual({ kind: "expired" });
  expect(await signUp.resend()).toBe("code-sent");
  const sessionToken = frontendClerkToken(window.location.origin, "new", "user_new");
  expect(await signUp.verify(fake.fixtureCodes.valid)).toEqual({ kind: "signed-in", sessionToken });
  const attempt = "POST /v1/client/sign_ups/sua_fixture";
  expect(api.calls.filter((call) => call.includes("sign_ups"))).toEqual([
    ...Array.from({ length: 4 }, () => "POST /v1/client/sign_ups"),
    `${attempt}/prepare_verification`,
    `${attempt}/attempt_verification`,
    `${attempt}/attempt_verification`,
    `${attempt}/prepare_verification`,
    `${attempt}/attempt_verification`,
  ]);
  // The browser still holds the new customer's session, so the provider would refuse any attempt until it ends.
  expect(await signUp.start(fake.newCustomer)).toBe("refused");
  expect(api.calls.slice(-2)).toEqual(["POST /v1/client/sessions", "POST /v1/client/sign_ups"]);
}, 30_000);
