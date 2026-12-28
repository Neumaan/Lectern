export const approvedClerkToken = "offline-approved-session";
const issuer = "https://clerk.lectern.test";
const defaultSubject = "user_fixture";
export const fixtureSessionExpiry = "2100-01-01T00:00:00.000Z";
const exp = Date.parse(fixtureSessionExpiry) / 1_000;
type FixtureSessionStatus = "active" | "revoked" | "unavailable";

/** Base64url without padding, built from web APIs so browser-environment tests can mint the same tokens. */
function encodeJwtPart(value: object) {
  const binary = String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

export function frontendClerkToken(workspaceOrigin: string, sessionName = "fixture", subject = defaultSubject) {
  const claims = {
    azp: workspaceOrigin,
    exp,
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
  subject = defaultSubject,
  factorClaims?: { iat: number | undefined; fva: unknown },
) {
  const minted: number[] = [];
  const browserToken = frontendClerkToken(workspaceOrigin, sessionName, subject);
  const workspaceToken =
    sessionName === "fixture" ? approvedClerkToken : `offline-approved-session-${sessionName}`;
  const session = `sess_${sessionName}`;
  const claims = { iss: issuer, sid: session, sub: subject, sts: "active", exp, ...factorClaims };
  let status = initialStatus;
  return {
    minted,
    sessionId: session,
    subject,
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

export function clerkFixtureProvider(...sessions: ReturnType<typeof clerkFixture>[]) {
  const findSession = (id: string) => sessions.find((session) => session.sessionId === id);
  return {
    async verify(token: string) {
      const session = sessions.find(
        ({ browserToken, workspaceToken }) => token === browserToken || token === workspaceToken,
      );
      return session?.provider.verify(token);
    },
    async session(id: string) {
      return findSession(id)?.provider.session(id);
    },
    async mint(id: string, expiresInSeconds: number) {
      return findSession(id)?.provider.mint(id, expiresInSeconds);
    },
  };
}
