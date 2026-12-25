import { expect, test } from "vitest";
import { approvedClerkToken, clerkFixture, frontendClerkToken } from "../../../../tests/fakes/clerk.ts";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import {
  createClerkSessionProvider,
  createClerkWorkspaceAuth,
  workspaceSessionLifetimeSeconds,
} from "../../index.ts";

const origin = "https://app.example.test";

test("rejects malformed credentials before contacting Clerk", async () => {
  const { options } = clerkFixture(origin);
  const provider = createClerkSessionProvider({
    ...options,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure() {
      throw new Error("Unexpected Clerk request");
    },
  });
  const auth = createClerkWorkspaceAuth(options, provider);
  expect(await auth.verify("Bearer invalid-token")).toBe(false);
  expect(await auth.exchange("Bearer invalid-token")).toBeUndefined();
});

test("requires Clerk claims for the workspace and an active session for the same user", async () => {
  const active = clerkFixture(origin);
  const revoked = clerkFixture(origin, "revoked");
  const otherOrigin = clerkFixture("https://other.example.test");
  const minted = `Bearer ${approvedClerkToken}`;
  const browser = `Bearer ${frontendClerkToken(origin)}`;
  expect(await createClerkWorkspaceAuth(active.options, active.provider).verify(minted)).toBe(true);
  expect(await createClerkWorkspaceAuth(active.options, active.provider).verify(browser)).toBe(true);
  expect(await createClerkWorkspaceAuth(revoked.options, revoked.provider).verify(minted)).toBe(false);
  expect(
    await createClerkWorkspaceAuth(active.options, otherOrigin.provider).verify(
      `Bearer ${frontendClerkToken("https://other.example.test")}`,
    ),
  ).toBe(false);
});

function recordClerkRequests(responses: Response[]) {
  const harness = createFetchHarness();
  const requests: { url: string; method: string; body: unknown; authorization: string | null }[] = [];
  harness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    requests.push({
      url: request.url,
      method: request.method,
      body: await request.json(),
      authorization: request.headers.get("authorization"),
    });
    return responses.shift() ?? new Response("", { status: 500 });
  });
  return { harness, requests };
}

test("mints the workspace session through the Clerk Backend API without retrying", async () => {
  const { harness, requests } = recordClerkRequests([
    Response.json({ object: "token", jwt: "minted" }),
    new Response("", { status: 503 }),
  ]);
  const failures: string[] = [];
  const provider = createClerkSessionProvider({
    ...clerkFixture(origin).options,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure: () => failures.push("mint"),
  });
  harness.install();
  try {
    expect(await provider.mint("sess_fixture", 28_800)).toEqual({ jwt: "minted" });
    expect(await provider.mint("sess_fixture", 28_800)).toBeUndefined();
  } finally {
    harness.restore();
  }
  const mint = {
    url: "https://api.clerk.com/v1/sessions/sess_fixture/tokens",
    method: "POST",
    body: { expires_in_seconds: 28_800 },
    authorization: "Bearer test-secret-key",
  };
  expect(requests).toEqual([mint, mint]);
  expect(failures).toEqual(["mint"]);
});

test("exchanges only a browser session token for the workspace session lifetime", async () => {
  const active = clerkFixture(origin);
  const auth = createClerkWorkspaceAuth(active.options, active.provider);
  expect(await auth.exchange(`Bearer ${frontendClerkToken(origin)}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 28_800,
  });
  expect(active.minted).toEqual([workspaceSessionLifetimeSeconds]);

  expect(await auth.exchange(`Bearer ${approvedClerkToken}`)).toBeUndefined();
  const revoked = clerkFixture(origin, "revoked");
  expect(
    await createClerkWorkspaceAuth(revoked.options, revoked.provider).exchange(
      `Bearer ${frontendClerkToken(origin)}`,
    ),
  ).toBeUndefined();
  expect(revoked.minted).toEqual([]);
  expect(active.minted).toHaveLength(1);
});
