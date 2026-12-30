import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { safeFetch } from "../../index.ts";

async function failWith(body: unknown) {
  const server = createLocalHttpServerHarness();
  onTestFinished(() => server.close());
  const url = await server.start((_req, res) => {
    res.writeHead(409, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  const result = await safeFetch(url, { method: "POST", deadlineMs: 5_000, maxAttempts: 1, schema: z.object({}) });
  return result.isErr() ? result.error : undefined;
}

test("an error status carries the provider's code and nothing else from the body", async () => {
  const failure = { code: "UPSTREAM_ERROR", status: 409, retryable: false };
  const answered = await failWith({ code: "IDEMPOTENCY_KEY_IN_PROGRESS", message: "private detail" });
  expect(answered).toMatchObject({ ...failure, providerCode: "IDEMPOTENCY_KEY_IN_PROGRESS" });
  expect(JSON.stringify(Object.entries(answered ?? {}))).not.toContain("private");
  for (const body of [{ code: "jane@example.com" }, { code: 7 }, { message: "none" }, null, "TEXT"]) {
    const other = await failWith(body);
    expect(other).toMatchObject(failure);
    expect(other).not.toHaveProperty("providerCode");
  }
});
