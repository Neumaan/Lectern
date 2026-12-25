export const approvedClerkToken = "offline-approved-session";
const issuer = "https://clerk.lectern.test";
const user = "user_fixture";
const session = "sess_fixture";

function encodeJwtPart(value: object) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function frontendClerkToken(workspaceOrigin: string) {
  const claims = {
    azp: workspaceOrigin,
    exp: 4_102_444_800,
    iat: 1_798_000_000,
    iss: issuer,
    sid: session,
    sub: user,
  };
  return `${encodeJwtPart({ alg: "RS256", typ: "JWT" })}.${encodeJwtPart(claims)}.offline-fixture-signature`;
}

export function verifyClerkFixture(token: string) {
  return Promise.resolve(token === approvedClerkToken);
}
export function recordClerkCookies() {
  const domains: string[] = [];
  return {
    domains,
    setCookie({ domain }: { domain: string }) {
      domains.push(domain);
      return Promise.resolve();
    },
  };
}

export function clerkFixture(workspaceOrigin: string, status = "active") {
  const minted: number[] = [];
  const claims = { iss: issuer, sid: session, sub: user, sts: "active" };
  return {
    minted,
    options: { issuer, workspaceOrigin },
    provider: {
      verify(token: string) {
        if (token === frontendClerkToken(workspaceOrigin))
          return Promise.resolve({ ...claims, azp: workspaceOrigin });
        return Promise.resolve(token === approvedClerkToken ? claims : undefined);
      },
      session(id: string) {
        return Promise.resolve(id === session ? { status, user_id: user } : undefined);
      },
      mint(id: string, expiresInSeconds: number) {
        minted.push(expiresInSeconds);
        return Promise.resolve(id === session && status === "active" ? { jwt: approvedClerkToken } : undefined);
      },
    },
  };
}
