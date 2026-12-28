export const approvedClerkToken = "offline-approved-session";
const issuer = "https://clerk.lectern.test";
const defaultSubject = "user_fixture";
export const fixtureSessionExpiry = "2100-01-01T00:00:00.000Z";
const exp = Date.parse(fixtureSessionExpiry) / 1_000;
type FixtureSessionStatus = "active" | "revoked" | "unavailable";
type FixtureUserProfile = {
  email?: string | null;
  emailVerified?: boolean;
  google?: {
    firstName?: string | null;
    lastName?: string | null;
    avatarUrl?: string | null;
    verified?: boolean;
  };
};

function buildFixtureUser(subject: string, sessionName: string, profile?: FixtureUserProfile) {
  const emailId = `idn_${sessionName}_email`;
  const email = profile?.email === undefined ? `${subject}@example.test` : profile.email;
  const emailAddresses =
    email === null
      ? []
      : [
          {
            id: emailId,
            email_address: email,
            verification: { status: profile?.emailVerified === false ? "unverified" : "verified" },
          },
        ];
  const externalAccounts =
    profile?.google === undefined
      ? []
      : [
          {
            id: `ext_${sessionName}_google`,
            provider: "oauth_google",
            first_name: profile.google.firstName ?? null,
            last_name: profile.google.lastName ?? null,
            avatar_url: profile.google.avatarUrl ?? null,
            verification: { status: profile.google.verified === false ? "unverified" : "verified" },
          },
        ];
  return {
    id: subject,
    primary_email_address_id: email === null ? null : emailId,
    email_addresses: emailAddresses,
    external_accounts: externalAccounts,
  };
}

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
  userProfile?: FixtureUserProfile,
) {
  const minted: number[] = [];
  const browserToken = frontendClerkToken(workspaceOrigin, sessionName, subject);
  const workspaceToken =
    sessionName === "fixture" ? approvedClerkToken : `offline-approved-session-${sessionName}`;
  const session = `sess_${sessionName}`;
  const claims = { iss: issuer, sid: session, sub: subject, sts: "active", exp, ...factorClaims };
  let status = initialStatus;
  let profile = userProfile;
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
    setUserProfile: (next: FixtureUserProfile | undefined) => {
      profile = next;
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
      user(id: string) {
        return Promise.resolve(
          id === subject && status !== "unavailable" ? buildFixtureUser(subject, sessionName, profile) : undefined,
        );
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
    async user(id: string) {
      return sessions.find((session) => session.subject === id)?.provider.user(id);
    },
  };
}
