import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll } from "vitest";
import { clerkFixture } from "../../../../tests/fakes/clerk.ts";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import { createMigratedPgliteDatabase } from "../../../../tests/fakes/runtime-config-harness.ts";
import { createClerkSessionProvider, createClerkWorkspaceAuth, type AccountDirectory } from "../../index.ts";

export const origin = "https://app.example.test";
const http = { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 10, maxBackoffMs: 20 };
export const clerkApi = {
  apiBaseUrl: "https://clerk-api.example.test/v1",
  deadlineMs: 1_500,
  maxAttempts: 1,
  http,
};
export const session = {
  lifetimeSeconds: 28_800,
  staffLifetimeSeconds: 28_800,
  customerMaxAgeSeconds: 604_800,
};

async function createTestAccounts(): Promise<{
  accounts: AccountDirectory;
  close: () => Promise<void>;
}> {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  const now = new Date("2026-12-28T10:00:00Z");
  return {
    accounts: {
      resolve: (identity) => database.resolveAccount(identity),
      provision: (identity) => database.provisionAccount({ ...identity, now, settings: {} }),
    },
    close: () => database.close(),
  };
}

export function registerTestAccounts(): () => AccountDirectory {
  let accounts: AccountDirectory | undefined;
  let close: (() => Promise<void>) | undefined;
  beforeAll(async () => {
    const setup = await createTestAccounts();
    accounts = setup.accounts;
    close = setup.close;
  }, 30_000);
  afterAll(() => close?.());
  return () => {
    if (accounts === undefined) throw new Error("Test accounts are not initialized");
    return accounts;
  };
}

export function recordClerkRequests(responses: Response[]) {
  const harness = createFetchHarness();
  const requests: {
    url: string;
    method: string;
    body: unknown;
    authorization: string | null;
    cacheControl: string | null;
  }[] = [];
  harness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    requests.push({
      url: request.url,
      method: request.method,
      body: request.body === null ? undefined : await request.json(),
      authorization: request.headers.get("authorization"),
      cacheControl: request.headers.get("cache-control"),
    });
    return responses.shift() ?? new Response("", { status: 500 });
  });
  return { harness, requests };
}

export function createAuthWithClerkBackend(
  accounts: AccountDirectory,
  verify: ReturnType<typeof clerkFixture>["provider"]["verify"],
  options?: {
    onProviderFailure?: () => void;
    onEmailCleanupFailure?: () => void;
    now?: () => Date;
  },
) {
  const { options: fixtureOptions } = clerkFixture(origin);
  const provider = createClerkSessionProvider({
    ...fixtureOptions,
    ...clerkApi,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure:
      options?.onProviderFailure ??
      (() => {
        throw new Error("Unexpected Clerk failure");
      }),
  });
  return createClerkWorkspaceAuth(
    {
      ...fixtureOptions,
      ...session,
      ...(options?.now ? { now: options.now } : {}),
      ...(options?.onEmailCleanupFailure ? { onEmailCleanupFailure: options.onEmailCleanupFailure } : {}),
    },
    { ...provider, verify },
    accounts,
  );
}

export function providerWithBudget(
  budget: { deadlineMs: number; maxAttempts: number },
  onProviderFailure: () => void,
) {
  return createClerkSessionProvider({
    ...clerkFixture(origin).options,
    ...clerkApi,
    ...budget,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure,
  });
}

export function createJwtSigner() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", cat: "cl_B7d4PD111AAA" });
  return { privateKey, publicKey, encode, header };
}
