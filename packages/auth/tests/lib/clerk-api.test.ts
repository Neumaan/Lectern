import { expect, onTestFinished, test, vi } from "vitest";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import { providerWithBudget, recordClerkRequests } from "./clerk-test-helpers.ts";

test("mints the workspace session through the Clerk Backend API without retrying", async () => {
  const { harness, requests } = recordClerkRequests([
    Response.json({ object: "token", jwt: "minted" }),
    new Response("", { status: 503 }),
  ]);
  const failures: string[] = [];
  const provider = providerWithBudget({ deadlineMs: 1_500, maxAttempts: 1 }, () => failures.push("mint"));
  harness.install();
  try {
    expect(await provider.mint("sess_fixture", 28_800)).toEqual({ jwt: "minted" });
    expect(await provider.mint("sess_fixture", 28_800)).toBeUndefined();
  } finally {
    harness.restore();
  }
  const mint = {
    url: "https://clerk-api.example.test/v1/sessions/sess_fixture/tokens",
    method: "POST",
    body: { expires_in_seconds: 28_800 },
    authorization: "Bearer test-secret-key",
    cacheControl: null,
  };
  expect(requests).toEqual([mint, mint]);
  expect(failures).toEqual(["mint"]);
});

test("retries a session lookup within the Clerk budget and never retries a mint", async () => {
  const active = { status: "active", user_id: "user_fixture" };
  const { harness, requests } = recordClerkRequests([
    new Response("", { status: 503 }),
    Response.json(active),
    new Response("", { status: 503 }),
    new Response("", { status: 503 }),
  ]);
  const failures: string[] = [];
  const provider = providerWithBudget({ deadlineMs: 1_500, maxAttempts: 3 }, () => failures.push("clerk"));
  harness.install();
  try {
    expect(await provider.session("sess_fixture")).toEqual(active);
    expect(await provider.mint("sess_fixture", 60)).toBeUndefined();
  } finally {
    harness.restore();
  }
  expect(requests.map((request) => request.method)).toEqual(["GET", "GET", "POST"]);
  expect(failures).toEqual(["clerk"]);
});

test("gives up on a Clerk lookup at the configured deadline", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  const harness = createFetchHarness();
  harness.install();
  onTestFinished(() => {
    harness.restore();
    vi.useRealTimers();
  });
  let callSignal: AbortSignal | undefined | null;
  harness.respondWith(
    (input, init) =>
      new Promise((_resolve, reject) => {
        callSignal = input instanceof Request ? input.signal : init?.signal;
        callSignal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), {
          once: true,
        });
      }),
  );
  const failures: string[] = [];
  const deadlineMs = 50;
  const provider = providerWithBudget({ deadlineMs, maxAttempts: 1 }, () => failures.push("clerk"));
  const lookup = provider.session("sess_fixture");
  await vi.advanceTimersByTimeAsync(deadlineMs - 1);
  expect([callSignal?.aborted, failures]).toEqual([false, []]);
  await vi.advanceTimersByTimeAsync(1);
  expect(await lookup).toBeUndefined();
  expect([callSignal?.aborted, failures]).toEqual([true, ["clerk"]]);
});

test("looks up users and session lists by encoded ID, uncached, and fails on a reply that breaks the schema", async () => {
  const { harness, requests } = recordClerkRequests([
    Response.json({ primary_email_address_id: null }),
    Response.json({ data: "not-a-list", total_count: 1 }),
  ]);
  const failures: string[] = [];
  const provider = providerWithBudget({ deadlineMs: 1_500, maxAttempts: 1 }, () => failures.push("clerk"));
  harness.install();
  try {
    expect(await provider.user?.("user/a b")).toEqual({
      primary_email_address_id: null,
      email_addresses: [],
      external_accounts: [],
    });
    expect(await provider.sessionsForUser("user&admin")).toBeUndefined();
  } finally {
    harness.restore();
  }
  expect(requests.map(({ url, method, cacheControl }) => [method, url, cacheControl])).toEqual([
    ["GET", "https://clerk-api.example.test/v1/users/user%2Fa%20b", "no-cache, no-store"],
    [
      "GET",
      "https://clerk-api.example.test/v1/sessions?user_id=user%26admin&status=active&paginated=true&limit=100",
      "no-cache, no-store",
    ],
  ]);
  expect(failures).toEqual(["clerk"]);
});
