export const approvedClerkToken = "offline-approved-session";
const issuer = "https://clerk.lectern.test";
const defaultSubject = "user_fixture";
export const fixtureSessionIssuedAt = "2026-12-23T17:46:40.000Z";
export const fixtureSessionExpiry = "2100-01-01T00:00:00.000Z";
const defaultIat = Date.parse(fixtureSessionIssuedAt) / 1_000;
const defaultExp = Date.parse(fixtureSessionExpiry) / 1_000;
type FixtureSessionStatus = "active" | "revoked" | "unavailable";
export type FixtureSessionTiming = {
  /** Unix timestamp in seconds when the session token expires. */
  exp?: number;
  /** Unix timestamp in seconds when the session token was issued. */
  iat?: number;
  /** Unix timestamp in seconds when the Clerk session was created. Defaults to `iat`. */
  createdAt?: number;
  /** Fixed or controllable clock for auth checks. */
  now?: () => Date;
};

export function fixedClerkClock(isoOrMs: string | number): () => Date {
  const time = typeof isoOrMs === "string" ? Date.parse(isoOrMs) : isoOrMs;
  return () => new Date(time);
}

/** Base64url without padding, built from web APIs so browser-environment tests can mint the same tokens. */
function encodeJwtPart(value: object) {
  const binary = String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

export function frontendClerkToken(
  workspaceOrigin: string,
  sessionName = "fixture",
  subject = defaultSubject,
  timing?: Pick<FixtureSessionTiming, "exp" | "iat">,
) {
  const claims = {
    azp: workspaceOrigin,
    exp: timing?.exp ?? defaultExp,
    iat: timing?.iat ?? defaultIat,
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
  timing?: FixtureSessionTiming,
) {
  const minted: number[] = [];
  const revoked: string[] = [];
  const exp = timing?.exp ?? defaultExp;
  const iat = timing?.iat ?? defaultIat;
  const createdAt = timing?.createdAt ?? iat;
  const now = timing?.now ?? (() => new Date(iat * 1_000));
  const browserToken = frontendClerkToken(workspaceOrigin, sessionName, subject, { exp, iat });
  const workspaceToken =
    sessionName === "fixture" ? approvedClerkToken : `offline-approved-session-${sessionName}`;
  const session = `sess_${sessionName}`;
  const claims = { iss: issuer, sid: session, sub: subject, sts: "active", exp, iat, ...factorClaims };
  let status = initialStatus;
  return {
    minted,
    revoked,
    exp,
    iat,
    createdAt,
    now,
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
          id === session && status !== "unavailable"
            ? { status, user_id: subject, created_at: createdAt * 1_000 }
            : undefined,
        );
      },
      sessionsForUser(userId: string) {
        if (userId === subject && status === "unavailable") return Promise.resolve(undefined);
        const data = userId === subject && status === "active" ? [{ id: session, status, user_id: subject }] : [];
        return Promise.resolve({ data, total_count: data.length });
      },
      mint(id: string, expiresInSeconds: number) {
        minted.push(expiresInSeconds);
        return Promise.resolve(id === session && status === "active" ? { jwt: workspaceToken } : undefined);
      },
      revoke(id: string) {
        if (id !== session || status === "unavailable") return Promise.resolve(undefined);
        revoked.push(id);
        status = "revoked";
        return Promise.resolve({ status: "revoked", user_id: subject });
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
    async sessionsForUser(userId: string) {
      const data: { id: string; status: string; user_id: string }[] = [];
      for (const entry of sessions) {
        if (entry.subject !== userId) continue;
        const result = await entry.provider.sessionsForUser(userId);
        if (result === undefined) return undefined;
        data.push(...result.data);
      }
      return { data, total_count: data.length };
    },
    async mint(id: string, expiresInSeconds: number) {
      return findSession(id)?.provider.mint(id, expiresInSeconds);
    },
    async revoke(id: string) {
      return findSession(id)?.provider.revoke(id);
    },
  };
}
