import { INTERNAL_ERROR_MESSAGE, privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createLogCapture, createSentryCapture } from "./tests/helpers.ts";

const workspaceOrigin = "https://app.example.test";
const requestId = "0c3f5e1a-7b2d-4e8f-9a6b-1d2c3e4f5a6b";
const credentials = {
  authorization: "Bearer canary-session-token",
  cookie: "lectern_session=canary-cookie-value; __session=canary-clerk-cookie",
  "x-request-id": requestId,
};

/** An API with the Clerk fixture, a captured log, and a Sentry reporter that delivers to a local ingest. */
async function observedApi() {
  const { logs, logger } = createLogCapture();
  const { sentry, envelopes } = await createSentryCapture(logs);
  const clerk = clerkFixture(workspaceOrigin, "active", "secrets", "user_canary_subject");
  const sessionLimits = loadOutboundBudgets({}).workspaceSession;
  const api = createApi(logger, {
    workspaceOrigin,
    database: await createMigratedPgliteDatabase({ useRuntimeRole: true }),
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...clerk.options, ...sessionLimits, now: clerk.now }, clerk.provider, accounts),
    sentry,
  });
  onTestFinished(() => api.close());
  // A private handler that fails with sensitive data in its error.
  api.get("/private/failing", (request) => {
    throw new Error(`failed for ${clerk.subject} ${request.headers.authorization} ${request.headers.cookie}`);
  });
  return { api, clerk, envelopes, logs };
}

test("failed exchange and private calls answer and log without any token or cookie value", async () => {
  const { api, clerk, envelopes, logs } = await observedApi();
  const grant = await api.inject({
    method: "POST",
    url: "/private/session/exchange",
    headers: { authorization: `Bearer ${clerk.browserToken}` },
  });
  expect(grant.json()).toEqual({ token: clerk.workspaceToken, maxAgeSeconds: 604_800 });
  const replies = [
    await api.inject({ method: "POST", url: "/private/session/exchange", headers: credentials }),
    await api.inject({ method: "GET", url: "/private/session", headers: credentials }),
    await api.inject({
      method: "GET",
      url: "/private/failing",
      headers: { ...credentials, authorization: `Bearer ${clerk.workspaceToken}` },
    }),
  ];
  await api.close();
  expect(replies.map((reply): unknown[] => [reply.statusCode, JSON.parse(reply.body)])).toEqual([
    [401, privateAccessErrors.unauthorized],
    [401, privateAccessErrors.unauthorized],
    [500, { code: "INTERNAL_ERROR", message: INTERNAL_ERROR_MESSAGE, requestId }],
  ]);
  expect(replies.filter((reply) => "set-cookie" in reply.headers)).toEqual([]);
  expect(envelopes).toHaveLength(1);
  expect(envelopes[0]).toContain(`"tags":{"request_id":"${requestId}","status":"500"}`);
  expect(logs.join("")).toContain(`"errCode":"INTERNAL_ERROR","requestId":"${requestId}","msg":"Request failed"`);
  const observed = [
    ...[grant, ...replies].map((reply) => JSON.stringify([reply.headers, reply.body])),
    ...envelopes,
    ...logs,
  ];
  expect(observed.filter((text) => /canary/u.test(text))).toEqual([]);
}, 30_000);
