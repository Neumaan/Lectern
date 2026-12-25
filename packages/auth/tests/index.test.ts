import { expect, test } from "vitest";
import { createWorkspaceAuth } from "../index.ts";

test("does not call the provider for a request without authorization", async () => {
  const unexpected = () => Promise.reject(new Error("Unexpected call without bearer credentials"));
  const auth = createWorkspaceAuth({ verify: unexpected, exchange: unexpected });
  expect(await auth.verify(undefined)).toBe(false);
  expect(await auth.exchange(undefined)).toBeUndefined();
});
