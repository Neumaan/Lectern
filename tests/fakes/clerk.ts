import { defaultLimits, googleAvatarOrigin } from "@acme/config";
import {
  combinedEmailHandlers,
  createFixtureEmailStore,
  fixtureEmailChangeCodes,
  type FixtureSessionStatus,
  type FixtureUserProfile,
} from "./clerk-emails.ts";

export { fixtureEmailChangeCodes };
export const approvedClerkToken = "offline-approved-session";
const issuer = "https://clerk.lectern.test";
const defaultSubject = "user_fixture";
export const fixtureSessionIssuedAt = "2026-12-23T17:46:40.000Z";
export const fixtureSessionExpiry = "2100-01-01T00:00:00.000Z";
const defaultIat = Date.parse(fixtureSessionIssuedAt) / 1_000;
const defaultExp = Date.parse(fixtureSessionExpiry) / 1_000;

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

type ClerkFixtureArgs = [
  workspaceOrigin: string,
  initialStatus?: FixtureSessionStatus,
  sessionName?: string,
  subject?: string,
  factorClaims?: { iat: number | undefined; fva: unknown },
  timing?: FixtureSessionTiming,
  userProfile?: FixtureUserProfile,
];

function resolveSessionTiming(timing?: FixtureSessionTiming) {
  const exp = timing?.exp ?? defaultExp;
  const iat = timing?.iat ?? defaultIat;
  return {
    exp,
    iat,
    createdAt: timing?.createdAt ?? iat,
    now: timing?.now ?? (() => new Date(iat * 1_000)),
  };
}

function createSessionMeta(args: ClerkFixtureArgs) {
  const [
    workspaceOrigin,
    initialStatus = "active",
    sessionName = "fixture",
    subject = defaultSubject,
    factorClaims,
    timing,
    userProfile,
  ] = args;
  const resolved = resolveSessionTiming(timing);
  const browserToken = frontendClerkToken(workspaceOrigin, sessionName, subject, resolved);
  const workspaceToken =
    sessionName === "fixture" ? approvedClerkToken : `offline-approved-session-${sessionName}`;
  const session = `sess_${sessionName}`;
  const claims = {
    iss: issuer,
    sid: session,
    sub: subject,
    sts: "active",
    exp: resolved.exp,
    iat: resolved.iat,
    ...factorClaims,
  };
  return {
    workspaceOrigin,
    initialStatus,
    sessionName,
    subject,
    userProfile,
    ...resolved,
    browserToken,
    workspaceToken,
    session,
    claims,
  };
}

function verifyFixtureToken(meta: ReturnType<typeof createSessionMeta>, token: string) {
  if (token === meta.browserToken) return Promise.resolve({ ...meta.claims, azp: meta.workspaceOrigin });
  return Promise.resolve(token === meta.workspaceToken ? meta.claims : undefined);
}

function createSessionMethods(
  meta: ReturnType<typeof createSessionMeta>,
  getStatus: () => FixtureSessionStatus,
  setStatus: (next: FixtureSessionStatus) => void,
) {
  const minted: number[] = [];
  const revoked: string[] = [];
  const { subject, createdAt, workspaceToken, session } = meta;
  return {
    minted,
    revoked,
    methods: {
      verify: (token: string) => verifyFixtureToken(meta, token),
      session: (id: string) => {
        const status = getStatus();
        if (status === "unavailable") return Promise.resolve(undefined);
        // The provider answers "not found" for another session, which is not an outage.
        const found = id === session;
        return Promise.resolve(found ? { status, user_id: subject, created_at: createdAt * 1_000 } : null);
      },
      sessionsForUser: (userId: string) => {
        const status = getStatus();
        if (userId === subject && status === "unavailable") return Promise.resolve(undefined);
        const data = userId === subject && status === "active" ? [{ id: session, status, user_id: subject }] : [];
        return Promise.resolve({ data, total_count: data.length });
      },
      mint: (id: string, expiresInSeconds: number) => {
        minted.push(expiresInSeconds);
        return Promise.resolve(id === session && getStatus() === "active" ? { jwt: workspaceToken } : undefined);
      },
      revoke: (id: string) => {
        if (id !== session || getStatus() === "unavailable") return Promise.resolve(undefined);
        revoked.push(id);
        setStatus("revoked");
        return Promise.resolve({ status: "revoked", user_id: subject });
      },
    },
  };
}

function createFixtureSessionProvider(
  meta: ReturnType<typeof createSessionMeta>,
  emailStore: ReturnType<typeof createFixtureEmailStore>,
  getStatus: () => FixtureSessionStatus,
  setStatus: (next: FixtureSessionStatus) => void,
) {
  const { minted, revoked, methods } = createSessionMethods(meta, getStatus, setStatus);
  const provider = {
    ...methods,
    user(id: string) {
      return Promise.resolve(
        id === meta.subject && getStatus() !== "unavailable" ? emailStore.buildUser() : undefined,
      );
    },
    createEmailAddress: emailStore.createEmailAddress,
    prepareEmailVerification: emailStore.prepareEmailVerification,
    attemptEmailVerification: emailStore.attemptEmailVerification,
    updateEmailAddress: emailStore.updateEmailAddress,
    deleteEmailAddress: emailStore.deleteEmailAddress,
  };
  return { minted, revoked, provider };
}

/** The auth options every fixture session is verified with. */
const fixtureOptions = (workspaceOrigin: string) => ({
  issuer,
  workspaceOrigin,
  listPageSize: defaultLimits.sessionListPageSize,
  listMaxPages: defaultLimits.sessionListMaxPages,
  avatarOrigin: googleAvatarOrigin,
});

export function clerkFixture(...args: ClerkFixtureArgs) {
  const meta = createSessionMeta(args);
  let status: FixtureSessionStatus = meta.initialStatus;
  const emailStore = createFixtureEmailStore(
    meta.sessionName,
    meta.subject,
    () => status === "unavailable",
    meta.userProfile,
  );
  const { minted, revoked, provider } = createFixtureSessionProvider(
    meta,
    emailStore,
    () => status,
    (next) => {
      status = next;
    },
  );
  return {
    minted,
    revoked,
    emailOperations: emailStore.emailOperations,
    exp: meta.exp,
    iat: meta.iat,
    createdAt: meta.createdAt,
    now: meta.now,
    sessionId: meta.session,
    subject: meta.subject,
    browserToken: meta.browserToken,
    workspaceToken: meta.workspaceToken,
    options: fixtureOptions(meta.workspaceOrigin),
    setSessionStatus: (next: FixtureSessionStatus) => {
      status = next;
    },
    setUserProfile: (next: FixtureUserProfile | undefined) => emailStore.setUserProfile(next),
    provider,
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
      const session = findSession(id);
      return session === undefined ? null : session.provider.session(id);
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
    ...combinedEmailHandlers(findUser, findEmailSession),
  };
}
