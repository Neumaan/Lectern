import { expect, test } from "vitest";
import { createWorkspaceAuth } from "../index.ts";

test("does not call the provider for a request without authorization", async () => {
  const verify = createWorkspaceAuth(() =>
    Promise.reject(new Error("Unexpected call without bearer credentials")),
  );
  expect(await verify(undefined)).toBe(false);
});
