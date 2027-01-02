import { safeFetch } from "@acme/http";
import { expect, onTestFinished, test } from "vitest";
import { startBrevo } from "./brevo.ts";

const email = {
  sender: { name: "Lectern", email: "billing@lectern.test" },
  to: [{ email: "owner@example.test" }],
  subject: "Subject",
  textContent: "Body",
  htmlContent: "<p>Body</p>",
};
const firstMessage = "a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d";
const secondMessage = "b2c3d4e5-f6a7-4b2c-9d3e-4f5a6b7c8d9e";

async function startMailbox() {
  const fake = await startBrevo();
  onTestFinished(fake.close);
  async function send(idempotencyKey: string, apiKey = fake.options.apiKey, deadlineMs = 2_000) {
    const response = await safeFetch(`${fake.options.apiBaseUrl}/smtp/email`, {
      deadlineMs,
      maxAttempts: 1,
      method: "POST",
      headers: { "api-key": apiKey },
      json: { ...email, headers: { idempotencyKey } },
      raw: true,
      observe: true,
    });
    if (response.isErr()) return response.error.code;
    return `${response.value.status} ${new TextDecoder().decode(response.value.bytes)}`;
  }
  return { ...fake, send };
}

test("takes one email per idempotency key and refuses a wrong API key or a key that is not a UUID", async () => {
  const { send, outbox } = await startMailbox();
  expect(await send(firstMessage, "wrong")).toBe("401 ");
  expect(await send("message-1")).toContain('400 {"code":"invalid_parameter"');
  expect(await send(firstMessage)).toContain("201 ");
  expect(await send(firstMessage)).toContain('400 {"code":"duplicate_parameter"');
  expect(outbox).toEqual([{ ...email, headers: { idempotencyKey: firstMessage } }]);
});

test("can refuse every email, or take one without ever answering", async () => {
  const { send, outbox, mailbox } = await startMailbox();
  mailbox.mode = "refused";
  expect(await send(firstMessage)).toContain('400 {"code":"invalid_parameter"');
  expect(outbox).toEqual([]);
  mailbox.mode = "timed-out";
  expect(await send(secondMessage, undefined, 1_000)).toBe("TIMEOUT");
  expect(outbox).toHaveLength(1);
  expect(mailbox.attempts).toBe(2);
});
