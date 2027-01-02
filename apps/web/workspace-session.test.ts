import {
  privateSessionPath,
  privateSessionRenewFailureHeader,
  privateSessionRenewPath,
  staffConsoleAccessPath,
} from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { apiOrigin, defaultGuardLimits, requestPath, signedInCookie } from "./tests/server-helpers.ts";
import {
  apiCallDeadlineMs,
  checkStaffConsoleAccess,
  checkWorkspaceSession,
  currentTime,
  renewForCall,
} from "./workspace-session.ts";

const fetchHarness = createFetchHarness();
const fixedNow = new Date("2027-01-02T12:00:00.000Z");
const nowSec = Math.floor(fixedNow.getTime() / 1_000);

function makeGuard(warnings: string[] = []) {
  return {
    apiOrigin,
    limits: defaultGuardLimits,
    logger: { warn: (message: string) => warnings.push(message) },
    now: () => fixedNow,
  };
}

function makeJwt(iat: number, exp: number): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return `${encode({ alg: "HS256" })}.${encode({ iat, exp })}.sig`;
}

function renewalGrantJson(token = "fresh-token", maxAgeSeconds = 600) {
  return Response.json({ token, expiresAt: "2027-01-02T12:10:00.000Z", maxAgeSeconds });
}

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

test("currentTime returns injected clock and apiCallDeadlineMs uses exchangeDeadlineMs", () => {
  expect(currentTime(makeGuard()).toISOString()).toBe("2027-01-02T12:00:00.000Z");
  expect(apiCallDeadlineMs(defaultGuardLimits)).toBe(defaultGuardLimits.exchangeDeadlineMs);
});

test("checkStaffConsoleAccess handles missing cookie, 204, 401, 503, and network errors", async () => {
  const guard = makeGuard();
  fetchHarness.install();
  expect(await checkStaffConsoleAccess(guard, null)).toBe("signed-out");
  expect(fetchHarness.callCount).toBe(0);

  const cases: [() => Response | Promise<Response>, string][] = [
    [() => new Response(null, { status: 204 }), "allowed"],
    [() => new Response(null, { status: 401 }), "signed-out"],
    [() => new Response(null, { status: 503 }), "unavailable"],
    [() => Promise.reject(new TypeError("offline")), "unavailable"],
  ];
  const results: string[] = [];
  for (const [respond] of cases) {
    fetchHarness.respondWith((input) => {
      expect(requestPath(input)).toBe(staffConsoleAccessPath);
      return respond();
    });
    results.push(await checkStaffConsoleAccess(guard, signedInCookie));
  }
  expect(results).toEqual(["allowed", "signed-out", "unavailable", "unavailable"]);
});

test("checkWorkspaceSession returns missing without a valid session cookie", async () => {
  fetchHarness.install();
  const status = await checkWorkspaceSession(makeGuard(), null, true, new Headers());
  expect(status).toBe("missing");
  expect(fetchHarness.callCount).toBe(0);
});

test("checkWorkspaceSession probes a fresh token and returns active on 204", async () => {
  const freshJwt = makeJwt(nowSec - 10, nowSec + 590);
  const paths: string[] = [];
  fetchHarness.respondWith((input) => {
    const path = requestPath(input);
    paths.push(path);
    return new Response(null, { status: path === privateSessionPath ? 204 : 500 });
  });
  fetchHarness.install();
  const status = await checkWorkspaceSession(
    makeGuard(),
    `${workspaceSessionCookie}=${freshJwt}`,
    false,
    new Headers(),
  );
  expect(status).toBe("active");
  expect(paths).toEqual([privateSessionPath]);
});

test("checkWorkspaceSession renews a fresh token when probe returns 401", async () => {
  const headers = new Headers();
  const freshJwt = makeJwt(nowSec - 10, nowSec + 590);
  const paths: string[] = [];
  fetchHarness.respondWith((input) => {
    const path = requestPath(input);
    paths.push(path);
    return path === privateSessionPath ? new Response(null, { status: 401 }) : renewalGrantJson();
  });
  fetchHarness.install();
  const status = await checkWorkspaceSession(makeGuard(), `${workspaceSessionCookie}=${freshJwt}`, true, headers);
  expect(status).toBe("active");
  expect(paths).toEqual([privateSessionPath, privateSessionRenewPath]);
  expect(headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=fresh-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure`,
  ]);
});

test("checkWorkspaceSession proactively renews an expiring token", async () => {
  const expiringJwt = makeJwt(nowSec - 400, nowSec + 100);
  const headers = new Headers();
  const paths: string[] = [];
  fetchHarness.respondWith((input) => {
    paths.push(requestPath(input));
    return renewalGrantJson("rotated-token", 900);
  });
  fetchHarness.install();
  const status = await checkWorkspaceSession(
    makeGuard(),
    `${workspaceSessionCookie}=${expiringJwt}`,
    false,
    headers,
  );
  expect(status).toBe("active");
  expect(paths).toEqual([privateSessionRenewPath]);
  expect(headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=rotated-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=900`,
  ]);
});

test("checkWorkspaceSession rejects immediately on max_age_reached", async () => {
  const expiringJwt = makeJwt(nowSec - 400, nowSec + 100);
  const paths: string[] = [];
  fetchHarness.respondWith((input) => {
    paths.push(requestPath(input));
    return new Response(null, {
      status: 401,
      headers: { [privateSessionRenewFailureHeader]: "max_age_reached" },
    });
  });
  fetchHarness.install();
  const status = await checkWorkspaceSession(
    makeGuard(),
    `${workspaceSessionCookie}=${expiringJwt}`,
    false,
    new Headers(),
  );
  expect(status).toBe("rejected");
  expect(paths).toEqual([privateSessionRenewPath]);
});

test("checkWorkspaceSession falls back to probe while token is live, and rejects once expired", async () => {
  const liveExpiringJwt = makeJwt(nowSec - 400, nowSec + 100);
  const expiredJwt = makeJwt(nowSec - 600, nowSec - 10);
  const paths: string[] = [];
  fetchHarness.respondWith((input) => {
    const path = requestPath(input);
    paths.push(path);
    if (path === privateSessionRenewPath) {
      return new Response(null, {
        status: 401,
        headers: { [privateSessionRenewFailureHeader]: "staff_non_renewable" },
      });
    }
    return new Response(null, { status: 204 });
  });
  fetchHarness.install();

  expect(
    await checkWorkspaceSession(makeGuard(), `${workspaceSessionCookie}=${liveExpiringJwt}`, false, new Headers()),
  ).toBe("active");
  expect(paths).toEqual([privateSessionRenewPath, privateSessionPath]);

  paths.length = 0;
  expect(
    await checkWorkspaceSession(makeGuard(), `${workspaceSessionCookie}=${expiredJwt}`, false, new Headers()),
  ).toBe("rejected");
  expect(paths).toEqual([privateSessionRenewPath]);
});

test("renewForCall returns bearer header and cookie on success, undefined otherwise", async () => {
  fetchHarness.respondWith(() => renewalGrantJson("call-token", 300));
  fetchHarness.install();
  expect(await renewForCall(makeGuard(), "Bearer old", true)).toEqual({
    authorization: "Bearer call-token",
    cookie: `${workspaceSessionCookie}=call-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=300; Secure`,
  });

  fetchHarness.respondWith(() => new Response(null, { status: 401 }));
  expect(await renewForCall(makeGuard(), "Bearer old", false)).toBeUndefined();
});
