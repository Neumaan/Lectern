import { clerkFixture, fixedClerkClock, frontendClerkToken } from "./clerk.ts";

const staffSessionName = "staffreverify";
const staffSubject = "user_staff";
const now = fixedClerkClock("2026-12-28T12:00:00.000Z");
const current = now().getTime() / 1_000;
const stale = current - 3_600;
const remainingSeconds = 7_200;
const proofExpiry = 4_102_444_800;
const verifiedWorkspaceToken = "offline-approved-session-reverified";

export const staffReverificationSessionId = `sess_${staffSessionName}`;

export function staffReverificationProof(origin: string, completed: boolean) {
  return frontendClerkToken(origin, staffSessionName, staffSubject, {
    iat: completed ? current : stale,
    exp: proofExpiry,
  });
}

export function createStaffReverificationFixture(origin: string) {
  const session = clerkFixture(
    origin,
    "active",
    staffSessionName,
    staffSubject,
    { fva: [0, 0], iat: stale },
    { exp: current + remainingSeconds, iat: stale, now },
  );
  const freshProof = staffReverificationProof(origin, true);
  const originalClaims = {
    iss: session.options.issuer,
    sid: session.sessionId,
    sub: session.subject,
    fva: [60, 0],
    iat: current,
  };
  return {
    session,
    now,
    acceptsToken: (token: string) => token === freshProof || token === verifiedWorkspaceToken,
    verify(token: string) {
      return Promise.resolve(
        token === freshProof
          ? { ...originalClaims, azp: origin, exp: current + 60 }
          : { ...originalClaims, exp: current + remainingSeconds },
      );
    },
    mint(lifetimeSeconds: number) {
      return Promise.resolve(lifetimeSeconds === remainingSeconds ? { jwt: verifiedWorkspaceToken } : undefined);
    },
  };
}
