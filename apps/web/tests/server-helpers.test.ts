import { workspaceSessionCookie } from "@acme/auth";
import { safeFetch } from "@acme/http";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import { createLocalHttpServerHarness } from "../../../tests/fakes/local-http-server.ts";
import {
  apiOrigin,
  expectRedirectToSignIn,
  expectRefusedAll,
  makeSessionState,
  recordAuthCalls,
  requestPath,
  signedInCookie,
  startAccessGuard,
  startWorkerFixture,
  testRelease,
  visitHttp,
} from "./server-helpers.ts";

const fetchHarness = createFetchHarness();
const server = createLocalHttpServerHarness();

afterEach(async () => {
  fetchHarness.reset();
  fetchHarness.restore();
  await server.close();
});

const refusal = (headers: Record<string, string>) => new Response(null, { status: 401, headers });

test("reads the path from a string, URL or Request and drops the query", () => {
  expect(requestPath(`${apiOrigin}/private/session?x=1`)).toBe("/private/session");
  expect(requestPath(new URL("/public/content", apiOrigin))).toBe("/public/content");
  expect(requestPath(new Request(`${apiOrigin}/internal/staff/access#top`))).toBe("/internal/staff/access");
});

test("records each faked API call with its method, path and bearer token", async () => {
  const calls = recordAuthCalls(fetchHarness, () => new Response("accepted", { status: 202 }));
  const budget = { raw: true, maxAttempts: 1, deadlineMs: 1000 } as const;
  const first = await safeFetch(`${apiOrigin}/private/session`, {
    ...budget,
    headers: { authorization: "Bearer one" },
  });
  await safeFetch(`${apiOrigin}/private/sign-out`, { ...budget, method: "POST" });
  const reply = first.isOk()
    ? [first.value.status, new TextDecoder().decode(first.value.bytes)]
    : first.error.code;
  expect(reply).toEqual([202, "accepted"]);
  expect(calls).toEqual(["GET /private/session Bearer one", "POST /private/sign-out null"]);
  expect(fetchHarness.callCount).toBe(2);
});

test("accepts only refusals that are 401 and set no cookie", async () => {
  const cases = [{ cookie: "a=1" }, { authorization: "Bearer bad" }];
  const seen: Record<string, string>[] = [];
  await expectRefusedAll((headers) => {
    seen.push(headers);
    return Promise.resolve(refusal({}));
  }, cases);
  expect(seen).toEqual(cases);
  await expect(expectRefusedAll(() => Promise.resolve(new Response(null)), cases)).rejects.toThrow(
    '{"cookie":"a=1"}',
  );
  const leaksCookie = () => Promise.resolve(refusal({ "set-cookie": "lectern_session=; Max-Age=0" }));
  await expect(expectRefusedAll(leaksCookie, cases)).rejects.toThrow("expected [ 'lectern_session=; Max-Age=0' ]");
});

test("accepts only a 302 response to /sign-in as a redirect to sign-in", () => {
  const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
  expectRedirectToSignIn({ kind: "response", response: redirect("/sign-in") });
  expect(() => expectRedirectToSignIn({ kind: "response", response: redirect("/app") })).toThrow("/app");
  expect(() => expectRedirectToSignIn({ kind: "document" })).toThrow("expected 'document' to be 'response'");
});

test("the worker fixture serves its fixed shell and bundle files with the test release", async () => {
  fetchHarness.install();
  const { assets, reports, visit } = startWorkerFixture();
  const head = await visit("/assets/app.js", { method: "HEAD" });
  expect([head.status, await head.text(), head.headers.get("x-release-identity")]).toEqual([200, "", testRelease]);
  expect([assets.requested, reports, fetchHarness.callCount]).toEqual([["/assets/app.js"], [], 0]);
});

test("the access guard fixture serves a signed-in document and visitHttp reports the reply", async () => {
  const calls = recordAuthCalls(fetchHarness);
  const { origin, warnings } = await startAccessGuard(server, testRelease);
  const reply = await visitHttp(`${origin}/app/settings/security`, {
    headers: { cookie: signedInCookie, accept: "text/html" },
  });
  expect([reply.status, reply.location, reply.body, reply.headers["x-release-identity"]]).toEqual([
    200,
    undefined,
    "document /index.html",
    testRelease,
  ]);
  const posted = await visitHttp(`${origin}/app`, { method: "POST", body: "ignored" });
  expect([posted.status, posted.headers["allow"]]).toEqual([405, "GET, HEAD"]);
  expect([calls, warnings]).toEqual([["GET /private/session Bearer session-token"], []]);
});

test("builds a Playwright storage state holding only the host-only workspace session cookie", () => {
  expect(makeSessionState("token-1", "app.localhost")).toEqual({
    origins: [],
    cookies: [
      {
        name: workspaceSessionCookie,
        value: "token-1",
        domain: "app.localhost",
        path: "/",
        expires: -1,
        httpOnly: true,
        secure: false,
        sameSite: "Lax",
      },
    ],
  });
});
