export const approvedClerkToken = "offline-approved-session";
const issuer = "https://clerk.lectern.test";
const user = "user_fixture";
type FixtureSessionStatus = "active" | "revoked" | "unavailable";

/** Base64url without padding, built from web APIs so browser-environment tests can mint the same tokens. */
function encodeJwtPart(value: object) {
  const binary = String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

export function frontendClerkToken(workspaceOrigin: string, sessionName = "fixture", subject = user) {
  const claims = {
    azp: workspaceOrigin,
    exp: 4_102_444_800,
    iat: 1_798_000_000,
    iss: issuer,
    sid: `sess_${sessionName}`,
    sub: subject,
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

export function clerkFixture(
  workspaceOrigin: string,
  initialStatus: FixtureSessionStatus = "active",
  sessionName = "fixture",
  subject = user,
) {
  const minted: number[] = [];
  const browserToken = frontendClerkToken(workspaceOrigin, sessionName, subject);
  const workspaceToken =
    sessionName === "fixture" ? approvedClerkToken : `offline-approved-session-${sessionName}`;
  const session = `sess_${sessionName}`;
  const claims = { iss: issuer, sid: session, sub: subject, sts: "active" };
  let status = initialStatus;
  return {
    minted,
    browserToken,
    workspaceToken,
    options: { issuer, workspaceOrigin },
    setSessionStatus: (next: FixtureSessionStatus) => {
      status = next;
    },
    provider: {
      verify(token: string) {
        if (token === browserToken) return Promise.resolve({ ...claims, azp: workspaceOrigin });
        return Promise.resolve(token === workspaceToken ? claims : undefined);
      },
      session(id: string) {
        return Promise.resolve(
          id === session && status !== "unavailable" ? { status, user_id: subject } : undefined,
        );
      },
      mint(id: string, expiresInSeconds: number) {
        minted.push(expiresInSeconds);
        return Promise.resolve(id === session && status === "active" ? { jwt: workspaceToken } : undefined);
      },
    },
  };
}
