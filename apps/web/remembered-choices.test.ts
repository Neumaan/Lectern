import { defaultPublicContent } from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { defaultGuardLimits, requestPath, signedInCookie } from "./tests/server-helpers.ts";
import { guardRequest } from "./workspace-guard.ts";

const harness = createFetchHarness();
const now = new Date("2027-01-02T00:00:00Z");
const plan = {
  key: "starter",
  monthlyCredits: 100,
  prices: [{ intervalMonths: 12, usdCents: 12000, taxIncluded: true }],
};

function defaultResponse(path: string, plans = [plan]) {
  if (path === "/private/session") return new Response(null, { status: 204 });
  if (path === "/public/content") return Response.json({ ...defaultPublicContent, onboardingChoices: { plans } });
  if (path === "/private/rpc/billing/overview") return Response.json({ json: {} });
  return undefined;
}

function install(plans = [plan]) {
  harness.respondWith(
    (input) => defaultResponse(requestPath(input), plans) ?? new Response(null, { status: 404 }),
  );
  harness.install();
}

async function request(path: string, cookie?: string, clock = now, method = "GET") {
  return guardRequest(
    {
      apiOrigin: "https://api.example.test",
      development: false,
      limits: defaultGuardLimits,
      logger: { warn: () => {} },
      now: () => clock,
    },
    new Request(`https://app.example.test${path}`, { method, ...(cookie ? { headers: { cookie } } : {}) }),
  );
}

function response(result: Awaited<ReturnType<typeof request>>) {
  if (result.decision.kind !== "response") throw new Error("Expected an HTTP response.");
  return result.decision.response;
}

async function chooseAndReadChoices(choosePath: string) {
  const result = await request(choosePath, signedInCookie);
  expect(response(result).headers.get("location")).toBe("/app");
  const cookie = result.headers.get("set-cookie")?.split(";")[0];
  const read = await request("/onboarding/choices", `${signedInCookie}; ${cookie}`);
  return (await response(read).json()) as unknown;
}

afterEach(() => {
  harness.reset();
  harness.restore();
});

test("remembers only published plan and interval on the workspace host before a fixed sign-up redirect", async () => {
  install();
  const result = await request(
    "/onboarding/choose?plan=starter&interval=annual&redirect=https://evil.test&unknown=value",
  );
  expect([response(result).status, response(result).headers.get("location")]).toEqual([302, "/sign-up"]);
  const cookie = result.headers.get("set-cookie") ?? "";
  expect(cookie).toContain("HttpOnly; SameSite=Lax; Max-Age=86400; Secure");
  expect(cookie).not.toContain("Domain=");
  expect(cookie).not.toContain("evil");
  const read = await request("/onboarding/choices", `${signedInCookie}; ${cookie.split(";")[0]}`);
  expect(await response(read).json()).toEqual({
    choices: { plan: "starter", interval: "annual" },
    unavailable: [],
    expired: false,
    originalPrice: { usdCents: 12000, taxIncluded: true, monthlyCredits: 100 },
    currentPrice: { usdCents: 12000, taxIncluded: true, monthlyCredits: 100 },
  });
});

test("expires the choice using the injected clock and clears its cookie", async () => {
  install();
  const chosen = await request("/onboarding/choose?plan=starter&interval=annual");
  const cookie = chosen.headers.get("set-cookie")?.split(";")[0];
  const read = await request(
    "/onboarding/choices",
    `${signedInCookie}; ${cookie}`,
    new Date(now.getTime() + 86400000),
  );
  expect(await response(read).json()).toEqual({ choices: {}, unavailable: [], expired: true });
  expect(read.headers.get("set-cookie")).toContain("Max-Age=0");
});

test("revalidates removed plans without substituting another plan", async () => {
  install();
  const chosen = await request("/onboarding/choose?plan=starter&interval=annual");
  const cookie = chosen.headers.get("set-cookie")?.split(";")[0];
  install([]);
  const read = await request("/onboarding/choices", `${signedInCookie}; ${cookie}`);
  expect(await response(read).json()).toEqual({ choices: {}, unavailable: ["plan"], expired: false });
});

test("keeps remembered choices private and refuses a write method", async () => {
  install();
  expect(response(await request("/onboarding/choices")).status).toBe(401);
  expect(response(await request("/onboarding/choose", undefined, now, "POST")).status).toBe(405);
});

test("signed-in owners without a subscription open plan selection and never gain access from a choice", async () => {
  install();
  expect(
    await chooseAndReadChoices("/onboarding/choose?plan=starter&interval=annual&template=private-template"),
  ).toMatchObject({
    choices: { plan: "starter", interval: "annual" },
    unavailable: ["template"],
  });
});

test("an authenticated failed order restores server-recorded terms and ignores URL offer overrides", async () => {
  const orderId = "00000000-0000-4000-8000-000000000081";
  harness.respondWith((input) => {
    const path = requestPath(input);
    if (path === "/private/rpc/billing/orderStatus")
      return Response.json({
        json: {
          orderId,
          status: "failed",
          kind: "plan",
          planKey: "starter",
          intervalMonths: 12,
          recordedTerms: { usdCents: 10000, taxIncluded: false, monthlyCredits: 90 },
          priceChanged: true,
        },
      });
    return defaultResponse(path) ?? new Response(null, { status: 404 });
  });
  harness.install();
  expect(
    await chooseAndReadChoices(
      `/onboarding/choose?recoveryOrder=${orderId}&plan=forged&interval=monthly&usdCents=1`,
    ),
  ).toMatchObject({
    choices: { plan: "starter", interval: "annual" },
    originalPrice: { usdCents: 10000, taxIncluded: false, monthlyCredits: 90 },
    currentPrice: { usdCents: 12000, taxIncluded: true, monthlyCredits: 100 },
  });
});

test("returns the original and newly published prices so confirmation can require review", async () => {
  install();
  const result = await request("/onboarding/choose?plan=starter&interval=annual");
  const cookie = result.headers.get("set-cookie")?.split(";")[0];
  install([{ ...plan, prices: [{ intervalMonths: 12, usdCents: 14000, taxIncluded: false }] }]);
  const read = await request("/onboarding/choices", `${signedInCookie}; ${cookie}`);
  expect(await response(read).json()).toMatchObject({
    originalPrice: { usdCents: 12000, taxIncluded: true, monthlyCredits: 100 },
    currentPrice: { usdCents: 14000, taxIncluded: false, monthlyCredits: 100 },
  });
});
