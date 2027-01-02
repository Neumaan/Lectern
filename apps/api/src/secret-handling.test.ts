import { INTERNAL_ERROR_MESSAGE, privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { loadApiStartup } from "./api-startup.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createLogCapture, createSentryCapture } from "./tests/helpers.ts";

const workspaceOrigin = "https://app.example.test";
const requestId = "0c3f5e1a-7b2d-4e8f-9a6b-1d2c3e4f5a6b";
const credentials = {
  authorization: "Bearer canary-session-token",
  cookie: "lectern_session=canary-cookie-value; __session=canary-clerk-cookie",
  "webhook-signature": "v1,canary-dodo-webhook-sig",
  "api-key": "canary-brevo-api-key",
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
    const parts = [
      clerk.subject,
      request.headers.authorization ?? "",
      request.headers.cookie ?? "",
      request.headers["webhook-signature"] ?? "",
      request.headers["api-key"] ?? "",
    ];
    throw new Error(`failed for ${parts.flat().join(" ")}`);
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

test("Dodo and Brevo credentials and webhook signatures never leak into logs or config errors", () => {
  const { logs, logger } = createLogCapture();
  const dodoKey = "test_canary_dodo_key";
  const webhookSecret = `whsec_${btoa("canary-dodo-webhook-secret")}`;
  const brevoKey = "canary-brevo-key";
  const startup = loadApiStartup(
    {
      APP_PROFILE: "local",
      OPERATIONS_TENANT_ID: "0199f0c0-0000-7000-8000-000000000005",
      DODO_API_KEY: dodoKey,
      DODO_WEBHOOK_SIGNING_SECRET: webhookSecret,
      BREVO_API_KEY: brevoKey,
      BREVO_SENDER_NAME: "Lectern",
      BREVO_SENDER_EMAIL: "billing@lectern.test",
    },
    logger,
  );
  logger.warn(
    {
      dodo: startup.options.billing?.dodo,
      dodoWebhook: startup.options.dodoWebhook,
      brevo: startup.email.brevo,
      headers: { "webhook-signature": "v1,canary-sig", "api-key": "canary-header-key" },
    },
    "provider check",
  );
  startup.options.billing?.dodo.onFailure?.({ code: "UPSTREAM_ERROR", status: 401 });
  const joined = logs.join("");
  for (const secret of [dodoKey, webhookSecret, brevoKey, "canary"]) expect(joined).not.toContain(secret);
  const badWebhook = { APP_PROFILE: "local", DODO_WEBHOOK_SIGNING_SECRET: "bad-canary-webhook" };
  expect(() => loadApiStartup(badWebhook)).toThrow("DODO_WEBHOOK_SIGNING_SECRET");
  expect(() => loadApiStartup(badWebhook)).not.toThrow("canary");
  const badBrevo = { APP_PROFILE: "local", BREVO_API_KEY: "canary-missing-sender" };
  expect(() => loadApiStartup(badBrevo)).toThrow("Fields: BREVO_SENDER_NAME, BREVO_SENDER_EMAIL");
  expect(() => loadApiStartup(badBrevo)).not.toThrow("canary");
});
