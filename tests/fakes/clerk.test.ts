import { expect, test } from "vitest";
import { approvedClerkToken, verifyClerkFixture } from "./clerk.ts";

test("the offline provider only recognizes its approved fixture", async () => {
  expect(await verifyClerkFixture(approvedClerkToken)).toBe(true);
  expect(await verifyClerkFixture("another-session")).toBe(false);
});
