import { privateSessionPath, staffConsoleAccessPath } from "@acme/api-contract";
import { workspaceCookieAuthorization, workspaceSessionTiming } from "@acme/auth";
import type { ConsumerLimits } from "@acme/config";
import { safeFetch } from "@acme/http";
import type { Visitor } from "./proxy-headers.ts";
import { renewWorkspaceSession, workspaceSessionCookieHeader } from "./sign-in-session.ts";

type SessionGuard = {
  apiOrigin: string;
  limits: ConsumerLimits["workspaceAccess"];
  logger: { warn(message: string): void };
  now?: () => Date;
  visitor?: Visitor | undefined;
};

type SessionStatus = "missing" | "active" | "rejected" | "unavailable";

type RenewalResult = { status: SessionStatus; maxAgeReached?: true };

export const currentTime = (guard: Pick<SessionGuard, "now">) => (guard.now ?? (() => new Date()))();

/** Deadline budget shared by non-exchange workspace server API calls (renewal, revocation, RPC, staff proxy). */
export function apiCallDeadlineMs(limits: ConsumerLimits["workspaceAccess"]): number {
  return limits.exchangeDeadlineMs;
}

export async function probeSession(
  { apiOrigin, limits }: SessionGuard,
  authorization: string,
): Promise<SessionStatus> {
  const session = await safeFetch(`${apiOrigin}${privateSessionPath}`, {
    headers: { authorization },
    empty: true,
    maxAttempts: 1,
    deadlineMs: limits.checkDeadlineMs,
  });
  if (session.isOk()) return "active";
  return session.error.code === "UPSTREAM_ERROR" && session.error.status === 401 ? "rejected" : "unavailable";
}

export async function checkStaffConsoleAccess(
  guard: SessionGuard,
  cookies: string | null,
): Promise<"allowed" | "signed-out" | "unavailable"> {
  const authorization = workspaceCookieAuthorization(cookies ?? undefined);
  if (authorization === undefined) return "signed-out";
  const result = await safeFetch(`${guard.apiOrigin}${staffConsoleAccessPath}`, {
    headers: { authorization },
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: guard.limits.checkDeadlineMs,
  });
  if (result.isErr()) return "unavailable";
  if (result.value.status === 204) return "allowed";
  if (result.value.status === 401) return "signed-out";
  return "unavailable";
}

function renewSession({ apiOrigin, limits, visitor, logger }: SessionGuard, authorization: string) {
  const renewal = { apiOrigin, renewDeadlineMs: apiCallDeadlineMs(limits), visitor };
  return renewWorkspaceSession({ ...renewal, warn: (message) => logger.warn(message) }, authorization);
}

async function attemptRenewal(
  guard: SessionGuard,
  authorization: string,
  secure: boolean,
  headers: Headers,
): Promise<RenewalResult> {
  const renewed = await renewSession(guard, authorization);
  if (renewed.kind === "renewed") {
    headers.append(
      "set-cookie",
      workspaceSessionCookieHeader(renewed.grant.token, renewed.grant.maxAgeSeconds, secure),
    );
    return { status: "active" };
  }
  if (renewed.kind === "rejected" && renewed.reason === "max_age_reached") {
    return { status: "rejected", maxAgeReached: true };
  }
  return { status: renewed.kind };
}

async function resolveRenewalStatus(
  guard: SessionGuard,
  authorization: string,
  remainingSeconds: number,
  options: { secure: boolean; headers: Headers },
): Promise<SessionStatus> {
  const renewed = await attemptRenewal(guard, authorization, options.secure, options.headers);
  if (renewed.status === "active" || renewed.maxAgeReached) return renewed.status;
  // A live token still signs in while renewal is down, and a refusal may name a staff session, which never renews.
  return remainingSeconds > 0 ? probeSession(guard, authorization) : renewed.status;
}

export async function checkWorkspaceSession(
  guard: SessionGuard,
  cookies: string | null,
  secure: boolean,
  headers: Headers,
): Promise<SessionStatus> {
  const authorization = workspaceCookieAuthorization(cookies ?? undefined);
  if (authorization === undefined) return "missing";
  const timing = workspaceSessionTiming(authorization, currentTime(guard).getTime());
  if (timing !== undefined && timing.remainingSeconds < timing.lifetimeSeconds / 2) {
    return resolveRenewalStatus(guard, authorization, timing.remainingSeconds, { secure, headers });
  }
  const status = await probeSession(guard, authorization);
  return status === "rejected" ? (await attemptRenewal(guard, authorization, secure, headers)).status : status;
}

/** Renews an expired session for a call that is already under way. */
export async function renewForCall(guard: SessionGuard, authorization: string, secure: boolean) {
  const renewed = await renewSession(guard, authorization);
  if (renewed.kind !== "renewed") return undefined;
  const { token, maxAgeSeconds } = renewed.grant;
  return {
    authorization: `Bearer ${token}`,
    cookie: workspaceSessionCookieHeader(token, maxAgeSeconds, secure),
  };
}
