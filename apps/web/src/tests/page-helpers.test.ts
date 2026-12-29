// @vitest-environment jsdom
import { defaultFeatures, defaultLocalization, defaultPublicContent } from "@acme/config";
import { safeFetch } from "@acme/http";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { expect, test } from "vitest";
import {
  createTestFetch,
  expectRateLimitedAlert,
  expectSessionExpiredAlert,
  jsonResponse,
  routePath,
  rpcJson,
  setupPageHarness,
  shellMetaResponse,
  submitField,
  validationErrorRpc,
} from "./page-helpers.ts";

const harness = setupPageHarness(() => import("../workspace-recovery.tsx"));
const copy = defaultPublicContent.copy;
const apiBase = "http://127.0.0.1:3000/private/rpc";

async function readText(path: string) {
  const result = await safeFetch(`${apiBase}${path}`, { raw: true, maxAttempts: 1, deadlineMs: 1000 });
  return result.isOk() ? new TextDecoder().decode(result.value.bytes) : result.error.code;
}

const read = async (path: string): Promise<unknown> => JSON.parse(await readText(path));

test("builds JSON responses with merged headers and wraps RPC payloads under json", async () => {
  const reply = jsonResponse({ ok: 1 }, 202, { "x-request-id": "req-5" });
  expect([reply.status, reply.headers.get("content-type"), reply.headers.get("x-request-id")]).toEqual([
    202,
    "application/json",
    "req-5",
  ]);
  expect(await reply.json()).toEqual({ ok: 1 });
  const rpc = rpcJson(["a"], 409);
  expect([rpc.status, await rpc.json()]).toEqual([409, { json: ["a"] }]);
});

test("answers each shell metadata read and leaves other requests unanswered", async () => {
  const custom = { ...defaultPublicContent, copy: { ...copy, profileHeading: "You" } };
  expect(await shellMetaResponse(`${apiBase}/workspace/content`, custom)?.json()).toEqual({ json: custom });
  expect(await shellMetaResponse(`${apiBase}/workspace/features`)?.json()).toEqual({ json: defaultFeatures });
  expect(await shellMetaResponse(`${apiBase}/workspace/localization`)?.json()).toEqual({
    json: defaultLocalization,
  });
  expect(await shellMetaResponse(`${apiBase}/workspace/bootstrap`)?.json()).toEqual({
    json: { appName: "Lectern", artifactTypes: [] },
  });
  expect(shellMetaResponse(`${apiBase}/account/profile/get`)).toBeUndefined();
});

test("builds a 400 RPC validation error carrying one field issue", async () => {
  const reply = validationErrorRpc("displayName", { code: "too_long", limit: 80 }, "req-v2");
  const body: unknown = await reply.json();
  expect(reply.status).toBe(400);
  expect(body).toMatchObject({
    json: {
      code: "BAD_REQUEST",
      status: 400,
      data: {
        code: "VALIDATION_ERROR",
        requestId: "req-v2",
        issues: [{ path: "displayName", code: "too_long", limit: 80 }],
      },
    },
  });
});

test("reads the path of a string, URL or Request", () => {
  expect([
    routePath(`${apiBase}/account/profile/get?x=1`),
    routePath(new URL("/sign-in", apiBase)),
    routePath(new Request(`${apiBase}/workspace/content`)),
  ]).toEqual(["/private/rpc/account/profile/get", "/sign-in", "/private/rpc/workspace/content"]);
});

test("creates an independent fetch fake that counts calls until restored", async () => {
  const fake = createTestFetch();
  fake.respondWith(() => new Response("faked"));
  fake.install();
  const text = await readText("/anything");
  fake.restore();
  expect([text, fake.callCount]).toEqual(["faked", 1]);
});

function formWithField(label: string, submits: string[]) {
  const form = document.createElement("form");
  form.innerHTML = `<label for="field">${label}</label><input id="field">`;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submits.push(form.querySelector("input")?.value ?? "");
  });
  document.body.append(form);
  return form;
}

test("fills a field and submits its form the requested number of times", async () => {
  const submits: string[] = [];
  const form = formWithField("Nickname", submits);
  await submitField("Nickname", "Ada", 3);
  expect(submits).toEqual(["Ada", "Ada", "Ada"]);
  form.remove();
  const orphan = document.createElement("div");
  orphan.innerHTML = '<label for="lonely">Lonely</label><input id="lonely">';
  document.body.append(orphan);
  await expect(submitField("Lonely", "x")).rejects.toThrow("The field is not inside a form.");
  orphan.remove();
});

test("loads the page module and serves shell metadata before the test's own handler", async () => {
  const seen: string[] = [];
  harness.respondWith((request) => {
    seen.push(routePath(request.url));
    return rpcJson({ ok: true });
  });
  const shell = await read("/workspace/features");
  const own = await read("/account/profile/get");
  expect([shell, own, seen]).toEqual([
    { json: defaultFeatures },
    { json: { ok: true } },
    ["/private/rpc/account/profile/get"],
  ]);
  expect(typeof harness.state.page.SessionExpired).toBe("function");
});

test("recognises the session-expired and rate-limited alerts and rejects the other one", () => {
  const { RateLimitNotice, SessionExpired } = harness.state.page;
  const expired = render(createElement(SessionExpired, { copy }));
  const expiredAlert = screen.getByRole("alert");
  expectSessionExpiredAlert(expiredAlert);
  expect(() => expectRateLimitedAlert(expiredAlert)).toThrow(copy.rateLimitedHeading);
  expired.unmount();
  render(createElement(RateLimitNotice, { copy, onRetry: () => undefined }));
  const limitedAlert = screen.getByRole("alert");
  expectRateLimitedAlert(limitedAlert);
  expect(() => expectSessionExpiredAlert(limitedAlert)).toThrow(copy.sessionExpiredHeading);
});
