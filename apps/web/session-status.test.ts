import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { recordAuthCalls, signedInCookie, startWorkerFixture } from "./tests/server-helpers.ts";

const fetchHarness = createFetchHarness();
const signedIn = { cookie: signedInCookie, accept: "text/html" };

afterEach(() => fetchHarness.restore());

test("only the public site can read a single uncached workspace session flag", async () => {
  const origin = "https://site.example.test";
  const { visit } = startWorkerFixture();
  const calls = recordAuthCalls(fetchHarness);
  const path = "/sign-in/session/status";
  for (const headers of [{}, { origin: "null" }, { origin: origin + ".other.test" }]) {
    const denied = await visit(path, { headers: { ...signedIn, ...headers } });
    expect(denied.status).toBe(403);
    expect(denied.headers.has("access-control-allow-origin")).toBe(false);
  }
  const refused = await visit(path, { method: "POST", headers: { origin } });
  expect(refused.status).toBe(405);
  expect(refused.headers.get("allow")).toBe("GET");
  expect(await (await visit(path, { headers: { origin } })).json()).toBe(false);
  expect(calls).toEqual([]);
  const reply = await visit(path, { headers: { origin, ...signedIn } });
  expect(await reply.json()).toBe(true);
  expect(reply.headers.get("access-control-allow-origin")).toBe(origin);
  expect(reply.headers.get("access-control-allow-credentials")).toBe("true");
  expect(reply.headers.get("cache-control")).toBe("no-store");
  expect(reply.headers.get("vary")).toBe("Origin");
  expect(reply.headers.getSetCookie()).toEqual([]);
  expect(calls).toEqual(["GET /private/session Bearer session-token"]);
});

test.each([401, 503])("a failed session check returning %i cannot expose account data", async (status) => {
  const calls = recordAuthCalls(fetchHarness, () => new Response(null, { status }));
  const { visit } = startWorkerFixture();
  const reply = await visit("/sign-in/session/status", {
    headers: { ...signedIn, origin: "https://site.example.test" },
  });
  expect(await reply.json()).toBe(false);
  expect(reply.headers.getSetCookie()).toEqual([]);
  expect(calls).toEqual([
    "GET /private/session Bearer session-token",
    ...(status === 401 ? ["POST /private/session/renew Bearer session-token"] : []),
  ]);
});
