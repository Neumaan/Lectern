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

export const fixtureEmailChangeCodes = { valid: "424242", expired: "111111" } as const;

type FixtureEmailRecord = {
  id: string;
  email_address: string;
  verification: { status: string };
};

function initialFixtureEmails(subject: string, sessionName: string, profile?: FixtureUserProfile) {
  const emailId = `idn_${sessionName}_email`;
  const email = profile?.email === undefined ? `${subject}@example.test` : profile.email;
  const emailAddresses: FixtureEmailRecord[] =
    email === null
      ? []
      : [
          {
            id: emailId,
            email_address: email,
            verification: { status: profile?.emailVerified === false ? "unverified" : "verified" },
          },
        ];
  return { primaryEmailId: email === null ? null : emailId, emailAddresses };
}

function buildFixtureUser(
  subject: string,
  sessionName: string,
  profile: FixtureUserProfile | undefined,
  emailAddresses: FixtureEmailRecord[],
  primaryEmailId: string | null,
) {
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
    primary_email_address_id: primaryEmailId,
    email_addresses: emailAddresses.map((entry) => ({
      ...entry,
      verification: { ...entry.verification },
    })),
    external_accounts: externalAccounts,
  };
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
  userProfile?: FixtureUserProfile,
) {
  const minted: number[] = [];
  const revoked: string[] = [];
  const emailOperations: string[] = [];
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
  let profile = userProfile;
  let emailCounter = 0;
  let { primaryEmailId, emailAddresses } = initialFixtureEmails(subject, sessionName, profile);
  const findEmail = (id: string) => emailAddresses.find((entry) => entry.id === id);
  return {
    minted,
    revoked,
    emailOperations,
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
    setUserProfile: (next: FixtureUserProfile | undefined) => {
      profile = next;
      ({ primaryEmailId, emailAddresses } = initialFixtureEmails(subject, sessionName, profile));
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
      user(id: string) {
        return Promise.resolve(
          id === subject && status !== "unavailable"
            ? buildFixtureUser(subject, sessionName, profile, emailAddresses, primaryEmailId)
            : undefined,
        );
      },
      createEmailAddress(userId: string, emailAddress: string) {
        if (userId !== subject || status === "unavailable") {
          return Promise.resolve({ ok: false as const, reason: "unavailable" as const });
        }
        const normalized = emailAddress.trim().toLowerCase();
        if (emailAddresses.some((entry) => entry.email_address.toLowerCase() === normalized)) {
          return Promise.resolve({ ok: false as const, reason: "rejected" as const });
        }
        emailCounter += 1;
        const id = `idn_${sessionName}_email_${emailCounter}`;
        emailAddresses.push({ id, email_address: normalized, verification: { status: "unverified" } });
        emailOperations.push(`create:${normalized}`);
        return Promise.resolve({ ok: true as const, id });
      },
      prepareEmailVerification(emailAddressId: string) {
        const entry = findEmail(emailAddressId);
        if (entry === undefined || status === "unavailable") {
          return Promise.resolve({ ok: false as const, reason: "unavailable" as const });
        }
        emailOperations.push(`prepare:${entry.email_address}`);
        return Promise.resolve({ ok: true as const });
      },
      attemptEmailVerification(emailAddressId: string, code: string) {
        const entry = findEmail(emailAddressId);
        if (entry === undefined || status === "unavailable") return Promise.resolve("unavailable" as const);
        emailOperations.push(`attempt:${entry.email_address}`);
        if (code === fixtureEmailChangeCodes.expired) return Promise.resolve("expired" as const);
        if (code !== fixtureEmailChangeCodes.valid) return Promise.resolve("incorrect" as const);
        entry.verification = { status: "verified" };
        return Promise.resolve("verified" as const);
      },
      updateEmailAddress(emailAddressId: string, params: { primary: boolean }) {
        const entry = findEmail(emailAddressId);
        if (entry === undefined || status === "unavailable" || entry.verification.status !== "verified") {
          return Promise.resolve(false);
        }
        if (params.primary) {
          primaryEmailId = entry.id;
          emailOperations.push(`primary:${entry.email_address}`);
        }
        return Promise.resolve(true);
      },
      deleteEmailAddress(emailAddressId: string) {
        const entry = findEmail(emailAddressId);
        if (entry === undefined || entry.id === primaryEmailId || status === "unavailable") {
          return Promise.resolve(false);
        }
        emailAddresses = emailAddresses.filter((item) => item.id !== emailAddressId);
        emailOperations.push(`delete:${entry.email_address}`);
        return Promise.resolve(true);
      },
    },
  };
}

export function clerkFixtureProvider(...sessions: ReturnType<typeof clerkFixture>[]) {
  const findSession = (id: string) => sessions.find((session) => session.sessionId === id);
  const findUser = (id: string) => sessions.find((session) => session.subject === id);
  const findEmailSession = (emailAddressId: string) =>
    sessions.find((session) => emailAddressId.startsWith(`idn_${session.sessionId.slice("sess_".length)}_`));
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
    async user(id: string) {
      return findUser(id)?.provider.user(id);
    },
    async createEmailAddress(userId: string, emailAddress: string) {
      const session = findUser(userId);
      return session
        ? session.provider.createEmailAddress(userId, emailAddress)
        : { ok: false as const, reason: "unavailable" as const };
    },
    async prepareEmailVerification(emailAddressId: string) {
      const session = findEmailSession(emailAddressId);
      return session
        ? session.provider.prepareEmailVerification(emailAddressId)
        : { ok: false as const, reason: "unavailable" as const };
    },
    async attemptEmailVerification(emailAddressId: string, code: string) {
      const session = findEmailSession(emailAddressId);
      return session ? session.provider.attemptEmailVerification(emailAddressId, code) : "unavailable";
    },
    async updateEmailAddress(emailAddressId: string, params: { primary: boolean }) {
      const session = findEmailSession(emailAddressId);
      return session ? session.provider.updateEmailAddress(emailAddressId, params) : false;
    },
    async deleteEmailAddress(emailAddressId: string) {
      const session = findEmailSession(emailAddressId);
      return session ? session.provider.deleteEmailAddress(emailAddressId) : false;
    },
  };
}
