import { expect, test } from "vitest";
import { accessEnded, setupEmail } from "./email-fixture.ts";

test("sends from the configured sender to one recipient with a UUID that stands for the message", async () => {
  const { brevo, deliver, queue } = await setupEmail();
  await queue(accessEnded());
  await deliver();
  expect(brevo.outbox).toMatchObject([
    {
      sender: { name: "Lectern", email: "billing@lectern.test" },
      to: [{ email: "owner@example.test" }],
      subject: "Your paid access has ended",
      textContent: "You can resubscribe from billing to regain paid access.",
    },
  ]);
  expect(brevo.outbox[0]?.headers.idempotencyKey).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u);
}, 30_000);

test("repeats a send that got no answer with the same key, so Brevo keeps one email", async () => {
  const { advance, brevo, deliver, instance, queue, stored } = await setupEmail();
  const email = instance({ brevo: { ...brevo.options, deadlineMs: 1_000 } });
  brevo.mailbox.mode = "timed-out";
  await queue(accessEnded());
  expect(await deliver(undefined, email)).toEqual(new Date("2027-01-10T09:01:00.000Z"));
  brevo.mailbox.mode = "accepted";
  advance(60_000);
  await deliver(undefined, email);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "sent", attempts: 2 }]);
  expect(brevo.mailbox.attempts).toBe(2);
  expect(brevo.outbox).toHaveLength(1);
}, 30_000);

test("repeats a refused send with a new key, so an earlier refusal cannot pass for a delivery", async () => {
  const { advance, brevo, deliver, queue, stored } = await setupEmail();
  brevo.mailbox.mode = "refused";
  await queue(accessEnded());
  await deliver();
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "pending", attempts: 1 }]);
  brevo.mailbox.mode = "accepted";
  advance(60_000);
  await deliver();
  expect(brevo.outbox).toHaveLength(1);
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "sent", attempts: 2 }]);
}, 30_000);

test("treats an empty refusal, such as a wrong API key, as not sent", async () => {
  const { brevo, deliver, instance, logs, queue, stored } = await setupEmail();
  await queue(accessEnded());
  await deliver(undefined, instance({ brevo: { ...brevo.options, apiKey: "wrong" } }));
  expect(await stored()).toEqual([{ message_key: "ended:1", status: "pending", attempts: 1 }]);
  expect(logs.join("")).toContain('"outcome":"refused","status":"pending","httpStatus":401');
}, 30_000);

test("logs the message key, notice and outcome, never the address, the wording or the API key", async () => {
  const { advance, brevo, deliver, logs, queue } = await setupEmail();
  brevo.mailbox.mode = "refused";
  await queue({ key: "low:1", notice: "lowCredits", values: { credits: 4321 } });
  await deliver();
  brevo.mailbox.mode = "accepted";
  advance(60_000);
  await deliver();
  const lines = logs.map((line): unknown => JSON.parse(line));
  const message = { messageKey: "low:1", notice: "lowCredits" };
  expect(lines).toMatchObject([
    { ...message, level: 40, outcome: "refused", status: "pending", httpStatus: 400 },
    { ...message, level: 30, outcome: "sent", status: "sent" },
  ]);
  expect(logs.join("")).not.toMatch(/owner@example|4321|running low|offline-brevo/u);
}, 30_000);
