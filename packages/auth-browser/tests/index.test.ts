import { expect, test } from "vitest";
import { createClerkEmailChallenge } from "../index.ts";

test("a challenge that cannot load the provider client never sends a code or signs in", async () => {
  const challenge = createClerkEmailChallenge("pk_test_invalid", { deadlineMs: 1500 });
  expect(await challenge.start("tester@lectern.test")).toBe("unavailable");
  expect(await challenge.resend()).toBe("unavailable");
  expect(await challenge.verify("424242")).toEqual({ kind: "unavailable" });
});
