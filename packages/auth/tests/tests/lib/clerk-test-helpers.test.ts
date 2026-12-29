import { UpstreamFailure } from "@acme/errors";
import { expect, test } from "vitest";
import { clerkFixture } from "../../../../../tests/fakes/clerk.ts";
import { providerSubjectSchema } from "../../../index.ts";
import {
  createAuthWithClerkBackend,
  origin,
  providerWithBudget,
  recordClerkRequests,
  registerTestAccounts,
} from "../../lib/clerk-test-helpers.ts";

const accounts = registerTestAccounts();

test("provisions an account in migrated PGlite and resolves it again by provider identity", async () => {
  const identity = { provider: "clerk", subject: providerSubjectSchema.parse("user_helper") } as const;
  expect(await accounts().resolve(identity)).toBeUndefined();
  const provisioned = await accounts().provision(identity);
  expect(await accounts().resolve(identity)).toEqual(provisioned);
  expect(provisioned.userId).toMatch(/^[0-9a-f-]{36}$/u);
});

test("records each Clerk request and answers 500 once the queued responses run out", async () => {
  const { harness, requests } = recordClerkRequests([Response.json({ jwt: "queued" })]);
  const failures: string[] = [];
  const provider = providerWithBudget({ deadlineMs: 1_000, maxAttempts: 1 }, () => failures.push("clerk"));
  harness.install();
  try {
    expect(await provider.mint("sess_helper", 90)).toEqual({ jwt: "queued" });
    expect(await provider.session("sess_helper")).toBeUndefined();
  } finally {
    harness.restore();
  }
  expect(requests).toEqual([
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_helper/tokens",
      method: "POST",
      body: { expires_in_seconds: 90 },
      authorization: "Bearer test-secret-key",
      cacheControl: null,
    },
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_helper",
      method: "GET",
      body: undefined,
      authorization: "Bearer test-secret-key",
      cacheControl: "no-cache, no-store",
    },
  ]);
  expect(failures).toEqual(["clerk"]);
});

test("a backend-wired auth throws on an unexpected Clerk failure unless the test handles it", async () => {
  const fixture = clerkFixture(origin, "active", "helperfail", "user_helperfail");
  const verify = (token: string) => fixture.provider.verify(token);
  const unavailable = () => recordClerkRequests([new Response("", { status: 503 })]).harness;
  const strict = unavailable();
  strict.install();
  try {
    await expect(
      createAuthWithClerkBackend(accounts(), verify).check(`Bearer ${fixture.workspaceToken}`),
    ).rejects.toThrow("Unexpected Clerk failure");
  } finally {
    strict.restore();
  }
  const failures: string[] = [];
  const handled = unavailable();
  handled.install();
  try {
    const auth = createAuthWithClerkBackend(accounts(), verify, {
      onProviderFailure: () => failures.push("clerk"),
    });
    await expect(auth.check(`Bearer ${fixture.workspaceToken}`)).rejects.toThrow(UpstreamFailure);
  } finally {
    handled.restore();
  }
  expect(failures).toEqual(["clerk"]);
});
