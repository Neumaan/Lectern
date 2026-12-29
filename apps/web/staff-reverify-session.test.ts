import { RATE_LIMITED_MESSAGE, privateSessionReverifyPath } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { SIGN_IN_SESSION_REVERIFY_PATH } from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { recordAuthCalls, signedInCookie, startWorkerFixture, workerOrigin } from "./tests/server-helpers.ts";

const fetchHarness = createFetchHarness();
const proofHeaders = {
  origin: workerOrigin,
  "sec-fetch-site": "same-origin",
  authorization: "Bearer verified-proof",
  cookie: signedInCookie,
};

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

test("the workspace host preserves the API's retry window for staff reverification", async () => {
  const payload = { code: "RATE_LIMITED", message: RATE_LIMITED_MESSAGE, requestId: "req-42" };
  const calls = recordAuthCalls(fetchHarness, () =>
    Response.json(payload, { status: 429, headers: { "retry-after": "22" } }),
  );
  const { visit } = startWorkerFixture();
  const response = await visit(SIGN_IN_SESSION_REVERIFY_PATH, { method: "POST", headers: proofHeaders });
  expect([response.status, response.headers.get("retry-after"), response.headers.getSetCookie()]).toEqual([
    429,
    "22",
    [],
  ]);
  expect(await response.json()).toEqual(payload);
  expect(calls).toEqual([`POST ${privateSessionReverifyPath} Bearer session-token`]);
});

const reverify = (headers: Record<string, string> = proofHeaders, method = "POST") =>
  startWorkerFixture().visit(SIGN_IN_SESSION_REVERIFY_PATH, { method, headers });

test("a confirmed second factor replaces the workspace session and clears the Clerk cookies", async () => {
  recordAuthCalls(fetchHarness, () => Response.json({ token: "fresh-token", maxAgeSeconds: 900 }));
  const response = await reverify({ ...proofHeaders, cookie: `${signedInCookie}; __session=clerk-token` });
  expect([response.status, await response.text()]).toEqual([204, ""]);
  const [session, ...cleared] = response.headers.getSetCookie();
  expect(session).toContain(`${workspaceSessionCookie}=fresh-token;`);
  expect(session).toContain("Max-Age=900");
  expect(session).toContain("HttpOnly");
  expect(cleared.length).toBeGreaterThan(0);
  expect(cleared.every((cookie) => cookie.startsWith("__session=;") && cookie.includes("Max-Age=0"))).toBe(true);
});

test("a refused proof answers 401 and a broken or unreachable API answers 503, both without a new session", async () => {
  const answers: [() => Response, number][] = [
    [() => new Response(null, { status: 401 }), 401],
    [() => new Response(null, { status: 500 }), 503],
    [() => Response.json({ token: "", maxAgeSeconds: 900 }), 503],
    [
      () => {
        throw new TypeError("network down");
      },
      503,
    ],
  ];
  for (const [answer, status] of answers) {
    const calls = recordAuthCalls(fetchHarness, answer);
    const response = await reverify();
    expect([response.status, response.headers.getSetCookie(), calls.length]).toEqual([status, [], 1]);
    fetchHarness.reset();
  }
});

test("a request without a same-origin proof and session never reaches the API", async () => {
  const calls = recordAuthCalls(fetchHarness);
  const { cookie, authorization, ...anonymous } = proofHeaders;
  const refused = [
    { ...anonymous, cookie },
    { ...anonymous, authorization },
    { ...proofHeaders, origin: "https://attacker.example.test", "sec-fetch-site": "cross-site" },
  ];
  for (const headers of refused) expect((await reverify(headers)).status).toBe(401);
  const wrongMethod = await reverify(proofHeaders, "GET");
  expect([wrongMethod.status, wrongMethod.headers.get("allow")]).toEqual([405, "POST"]);
  expect(calls).toEqual([]);
});
