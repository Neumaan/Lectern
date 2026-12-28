import { expect, test } from "vitest";
import { createWorkspaceAuth } from "../index.ts";

test("does not call the provider for a request without authorization", async () => {
  const unexpected = () => Promise.reject(new Error("Unexpected call without bearer credentials"));
  const auth = createWorkspaceAuth({
    check: unexpected,
    verify: unexpected,
    exchange: unexpected,
    renew: unexpected,
    revoke: unexpected,
    revokeAll: unexpected,
  });
  expect(await auth.check(undefined)).toBe(false);
  expect(await auth.verify(undefined)).toBeUndefined();
  expect(await auth.exchange(undefined)).toBeUndefined();
  expect(await auth.renew(undefined)).toBeUndefined();
  expect(await auth.revoke(undefined)).toBe(false);
  expect(await auth.revokeAll(undefined)).toBe(false);
});
