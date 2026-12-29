import { generateKeyPairSync, sign } from "node:crypto";
import { expect, test } from "vitest";
import { clerkFixture, fixtureSessionExpiry } from "../../../../tests/fakes/clerk.ts";
import { createClerkSessionProvider, createClerkWorkspaceAuth } from "../../index.ts";
import { clerkApi, origin, recordClerkRequests, registerTestAccounts, session } from "./clerk-test-helpers.ts";

const accounts = registerTestAccounts();
const issuedAt = Date.parse("2026-12-28T10:00:00Z") / 1_000;

async function verifyWithClaims(
  suffix: string,
  subject: string,
  claims: { iat: number | undefined; fva: unknown[] },
) {
  const fixture = clerkFixture(origin, "active", suffix, subject, claims);
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: () => new Date("2026-12-28T10:00:45Z") },
    fixture.provider,
    accounts(),
  );
  await auth.exchange(`Bearer ${fixture.browserToken}`);
  return auth.verify(`Bearer ${fixture.workspaceToken}`);
}

test.each([
  { fva: [8, 3], iat: issuedAt, age: 225 },
  { fva: [8, 0], iat: issuedAt, age: 45 },
  { fva: [8, -1], iat: issuedAt, age: undefined },
  { fva: [8, "0"], iat: issuedAt, age: undefined },
  { fva: [8, 0, 0], iat: issuedAt, age: undefined },
  { fva: [8, 0], iat: undefined, age: undefined },
  { fva: [8, 0], iat: issuedAt + 46, age: undefined },
])("reads the second-factor age from verified claims ($fva, $iat)", async ({ fva, iat, age }) => {
  const principal = await verifyWithClaims("factor", "user_factor", { iat, fva });
  expect(principal).toMatchObject({ sessionExpiresAt: new Date(fixtureSessionExpiry) });
  expect(principal?.secondFactorAgeSeconds).toBe(age);
});

test.each([
  { fva: [2, -1], iat: issuedAt, firstAge: 165, secondAge: undefined },
  { fva: [8, 3], iat: issuedAt, firstAge: 525, secondAge: 225 },
  { fva: [-1, 0], iat: issuedAt, firstAge: undefined, secondAge: 45 },
  { fva: [0, -1], iat: undefined, firstAge: undefined, secondAge: undefined },
  { fva: [0, -1], iat: issuedAt + 46, firstAge: undefined, secondAge: undefined },
])("reads the first-factor age from verified claims ($fva, $iat)", async ({ fva, iat, firstAge, secondAge }) => {
  const principal = await verifyWithClaims("firstfactor", "user_firstfactor", { iat, fva });
  expect(principal?.firstFactorAgeSeconds).toBe(firstAge);
  expect(principal?.secondFactorAgeSeconds).toBe(secondAge);
});

function buildSignedFactorJwt(fixture: ReturnType<typeof clerkFixture>, iat: number) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", cat: "cl_B7d4PD111AAA" });
  const claims = {
    iss: fixture.options.issuer,
    azp: origin,
    sid: fixture.sessionId,
    sub: fixture.subject,
    iat,
    exp: Date.parse(fixtureSessionExpiry) / 1_000,
    fva: [5, 3],
  };
  const payload = `${header}.${encode(claims)}`;
  const signature = sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url");
  return {
    jwtKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
    token: `${payload}.${signature}`,
    tampered: `${header}.${encode({ ...claims, fva: [5, 0] })}.${signature}`,
  };
}

test("requires the second-factor claim to be covered by Clerk's signature", async () => {
  const fixture = clerkFixture(origin, "active", "signed", "user_signed");
  const iat = Date.parse("2020-01-01T00:00:00Z") / 1_000;
  const { jwtKey, token, tampered } = buildSignedFactorJwt(fixture, iat);
  const { harness } = recordClerkRequests([
    Response.json({ status: "active", user_id: fixture.subject }),
    Response.json({ jwt: fixture.workspaceToken }),
    Response.json({ status: "active", user_id: fixture.subject }),
  ]);
  const provider = createClerkSessionProvider({
    ...fixture.options,
    ...clerkApi,
    jwtKey,
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure: () => {
      throw new Error("Unexpected Clerk request");
    },
  });
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: () => new Date((iat + 45) * 1_000) },
    provider,
    accounts(),
  );
  harness.install();
  try {
    expect(await auth.exchange(`Bearer ${token}`)).toEqual({
      token: fixture.workspaceToken,
      maxAgeSeconds: 604_755,
    });
    expect(await auth.verify(`Bearer ${tampered}`)).toBeUndefined();
    expect(await auth.verify(`Bearer ${token}`)).toMatchObject({ secondFactorAgeSeconds: 225 });
  } finally {
    harness.restore();
  }
});
