import { expect, test } from "vitest";
import { accessEnded, setupEmail } from "../../lib/email-fixture.ts";

test("queues for one of two tenants and moves its clock only when told", async () => {
  const { advance, clock, queue, stored, otherTenantId } = await setupEmail();
  expect(await queue(accessEnded())).toBe(true);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "pending", attempts: 0 }]);
  expect(await stored(otherTenantId)).toEqual([]);
  advance(1_500);
  expect(clock.now.toISOString()).toBe("2027-01-10T09:00:01.500Z");
}, 30_000);
