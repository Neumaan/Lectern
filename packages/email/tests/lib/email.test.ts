import type { Database } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import { expect, test } from "vitest";
import { accessEnded, setupEmail } from "./email-fixture.ts";

const minute = 60_000;

test("queues a message once per key, inside the transaction of its cause", async () => {
  const { brevo, database, deliver, email, notices, queue, stored, tenantId } = await setupEmail();
  const failed = database.withTenant(tenantId, async (tx) => {
    expect(await email.queue(tx, accessEnded("ended:rolled-back"), notices)).toBe(true);
    throw new Error("cause failed");
  });
  await expect(failed).rejects.toThrow("cause failed");
  expect(await stored()).toEqual([]);
  expect(await Promise.all([queue(accessEnded()), queue(accessEnded())])).toEqual([true, false]);
  expect(await deliver()).toBeUndefined();
  expect(await queue(accessEnded())).toBe(false);
  await deliver();
  expect(brevo.outbox).toHaveLength(1);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "sent", attempts: 1 }]);
}, 30_000);

test("does not queue a switched-off notice, and drops one switched off while it waited", async () => {
  const { brevo, deliver, notices, queue, stored } = await setupEmail();
  await queue(accessEnded("ended:waiting"));
  notices.accessEnded.enabled = false;
  expect(await queue(accessEnded("ended:off"))).toBe(false);
  expect(await deliver()).toBeUndefined();
  notices.accessEnded.enabled = true;
  await deliver();
  expect(brevo.outbox).toEqual([]);
  expect(await stored()).toEqual([{ message_key: "ended:waiting", status: "skipped", attempts: 1 }]);
}, 30_000);

test("refuses a message whose key or values do not fit its notice", async () => {
  const { queue, stored } = await setupEmail();
  await expect(queue(accessEnded(""))).rejects.toBeInstanceOf(ValidationFailure);
  const fractional = { key: "low:1", notice: "lowCredits", values: { credits: 1.5 } } as const;
  await expect(queue(fractional)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  expect(await stored()).toEqual([]);
}, 30_000);

test("each tenant's messages go only to that tenant's address", async () => {
  const { brevo, deliver, email, notices, queue, stored, tenantId, otherTenantId } = await setupEmail();
  await queue(accessEnded());
  await queue(accessEnded(), otherTenantId);
  const addresses = new Map([
    [tenantId, "owner@example.test"],
    [otherTenantId, "other@example.test"],
  ]);
  const address = async (tx: { currentTenantId(): Promise<typeof tenantId> }) =>
    addresses.get(await tx.currentTenantId());
  await email.deliver(otherTenantId, { notices, address });
  expect(brevo.outbox.map(({ to }) => to)).toEqual([[{ email: "other@example.test" }]]);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "pending", attempts: 0 }]);
  await deliver();
  expect(brevo.outbox.map(({ to }) => to[0]?.email)).toEqual(["other@example.test", "owner@example.test"]);
}, 30_000);

test("two instances delivering at once send each message once", async () => {
  const { brevo, deliver, instance, queue, stored } = await setupEmail();
  for (const key of ["ended:1", "ended:2", "ended:3"]) await queue(accessEnded(key));
  await Promise.all([deliver(), deliver(undefined, instance())]);
  expect(brevo.mailbox.attempts).toBe(3);
  expect(brevo.outbox).toHaveLength(3);
  expect((await stored()).map(({ status, attempts }) => [status, attempts])).toEqual([
    ["sent", 1],
    ["sent", 1],
    ["sent", 1],
  ]);
}, 30_000);

test("retries a refused message with doubling delays up to a ceiling, then gives up", async () => {
  const { advance, brevo, clock, deliver, instance, queue, stored } = await setupEmail();
  const email = instance({
    delivery: { maxAttempts: 5, baseRetryMs: minute, maxRetryMs: 5 * minute, claimMs: minute },
  });
  brevo.mailbox.mode = "refused";
  await queue(accessEnded());
  const delays: number[] = [];
  for (let due = await deliver(undefined, email); due !== undefined; due = await deliver(undefined, email)) {
    const delay = due.getTime() - clock.now.getTime();
    delays.push(delay / minute);
    advance(delay - 1);
    expect(await deliver(undefined, email)).toEqual(due);
    advance(1);
  }
  expect(delays).toEqual([1, 2, 4, 5]);
  expect(brevo.mailbox.attempts).toBe(5);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "failed", attempts: 5 }]);
}, 30_000);

test("keeps a message without an address and sends it once the address is known", async () => {
  const { advance, brevo, deliver, queue, recipients, stored } = await setupEmail();
  recipients.address = undefined;
  await queue(accessEnded());
  expect(await deliver()).toEqual(new Date("2027-01-10T09:01:00.000Z"));
  expect(brevo.mailbox.attempts).toBe(0);
  recipients.address = "owner@example.test";
  advance(minute);
  await deliver();
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "sent", attempts: 2 }]);
}, 30_000);

test("another instance finishes a message whose sender died, and Brevo drops the repeat", async () => {
  const { advance, brevo, database, deliver, instance, queue, stored } = await setupEmail();
  await queue(accessEnded());
  let transactions = 0;
  const dying: Pick<Database, "withTenant"> = {
    withTenant: (tenant, work) => {
      transactions += 1;
      return transactions > 1 ? Promise.reject(new Error("process died")) : database.withTenant(tenant, work);
    },
  };
  await expect(deliver(undefined, instance({ database: dying }))).rejects.toThrow("process died");
  expect(await deliver()).toEqual(new Date("2027-01-10T09:01:00.000Z"));
  expect(brevo.mailbox.attempts).toBe(1);
  advance(minute);
  expect(await deliver()).toBeUndefined();
  expect([brevo.mailbox.attempts, brevo.outbox.length]).toEqual([2, 1]);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "sent", attempts: 2 }]);
}, 30_000);

test("a sender that answers after its claim ended cannot change the attempt that replaced it", async () => {
  const { advance, brevo, database, deliver, instance, queue, stored } = await setupEmail();
  await queue(accessEnded());
  const impatient = instance({ brevo: { ...brevo.options, deadlineMs: 1_000 } });
  let transactions = 0;
  const slow: Pick<Database, "withTenant"> = {
    async withTenant(tenant, work) {
      transactions += 1;
      if (transactions === 2) {
        advance(minute);
        brevo.mailbox.mode = "timed-out";
        expect(await deliver(undefined, impatient)).toEqual(new Date("2027-01-10T09:03:00.000Z"));
      }
      return database.withTenant(tenant, work);
    },
  };
  const refused = instance({ database: slow, brevo: { ...brevo.options, apiKey: "wrong" } });
  expect(await deliver(undefined, refused)).toEqual(new Date("2027-01-10T09:03:00.000Z"));
  brevo.mailbox.mode = "accepted";
  advance(2 * minute);
  await deliver();
  expect(brevo.outbox).toHaveLength(1);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "sent", attempts: 3 }]);
}, 30_000);

test("gives up without sending when the configured attempts are already used", async () => {
  const { advance, brevo, deliver, instance, queue, stored } = await setupEmail();
  brevo.mailbox.mode = "refused";
  await queue(accessEnded());
  await deliver();
  advance(minute);
  brevo.mailbox.mode = "accepted";
  const delivery = { maxAttempts: 1, baseRetryMs: minute, maxRetryMs: minute, claimMs: minute };
  expect(await deliver(undefined, instance({ delivery }))).toBeUndefined();
  expect(brevo.outbox).toEqual([]);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "failed", attempts: 2 }]);
}, 30_000);

test("without Brevo settings a message waits untouched", async () => {
  const { deliver, instance, queue, stored } = await setupEmail();
  await queue(accessEnded());
  expect(await deliver(undefined, instance({ brevo: undefined }))).toBeUndefined();
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "pending", attempts: 0 }]);
}, 30_000);
