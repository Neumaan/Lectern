import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { readCheckoutSession, type DodoSettings } from "../../index.ts";

const server = createLocalHttpServerHarness();
afterEach(() => server.close());

const settingsFor = (apiBaseUrl: string): DodoSettings => ({
  apiBaseUrl,
  apiKey: "test-key",
  checkoutOrigin: "https://checkout.example.test",
  deadlineMs: 2_000,
  maxAttempts: 1,
  baseBackoffMs: 5,
  maxBackoffMs: 10,
});

test("readCheckoutSession parses a valid Dodo session and maps snake_case fields", async () => {
  const url = await server.start((req, res) => {
    expect(req.url).toBe("/checkouts/cks_abc-1");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "cks_abc-1",
        expires_at: "2027-01-02T10:00:00+02:00",
        payment_id: "pay_123",
        payment_status: "succeeded",
      }),
    );
  });
  const session = await readCheckoutSession(settingsFor(url), "cks_abc-1");
  expect(session).toEqual({
    id: "cks_abc-1",
    expiresAt: new Date("2027-01-02T08:00:00.000Z"),
    paymentId: "pay_123",
    paymentStatus: "succeeded",
  });
});

test("readCheckoutSession returns undefined on 404 and normalizes null payment fields", async () => {
  const url = await server.start((req, res) => {
    if (req.url === "/checkouts/cks_missing") {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ code: "NOT_FOUND" }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "cks_open",
        expires_at: "2027-01-02T10:00:00Z",
        payment_id: null,
        payment_status: null,
      }),
    );
  });
  expect(await readCheckoutSession(settingsFor(url), "cks_missing")).toBeUndefined();
  expect(await readCheckoutSession(settingsFor(url), "cks_open")).toEqual({
    id: "cks_open",
    expiresAt: new Date("2027-01-02T10:00:00.000Z"),
    paymentId: undefined,
    paymentStatus: undefined,
  });
});

test("readCheckoutSession rejects invalid session IDs, mismatched IDs, and upstream 500 errors", async () => {
  const url = await server.start((req, res) => {
    if (req.url === "/checkouts/cks_mismatch") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "cks_other", expires_at: "2027-01-02T10:00:00Z" }));
      return;
    }
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ code: "INTERNAL_SERVER_ERROR" }));
  });
  await expect(readCheckoutSession(settingsFor(url), "../bad")).rejects.toMatchObject({
    code: "UPSTREAM_ERROR",
    retryable: true,
  });
  await expect(readCheckoutSession(settingsFor(url), "cks_mismatch")).rejects.toMatchObject({
    code: "UPSTREAM_ERROR",
    retryable: true,
  });
  await expect(readCheckoutSession(settingsFor(url), "cks_boom")).rejects.toMatchObject({
    code: "UPSTREAM_ERROR",
    retryable: true,
  });
});
