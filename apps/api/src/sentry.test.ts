import { expect, onTestFinished, test } from "vitest";
import { createLocalHttpServerHarness, readRequestBody } from "../../../tests/fakes/local-http-server.ts";
import { createApi } from "./index.ts";
import { createSentryReporter } from "./sentry.ts";

const release = "ab".repeat(32);
const requestId = "f5c16818-af40-4d52-b948-1e0dd9e31efc";

async function unavailableIngest() {
  const receiver = createLocalHttpServerHarness();
  const seen: string[] = [];
  let received: () => void = () => undefined;
  let finish: () => void = () => undefined;
  const first = new Promise<void>((resolve) => {
    received = resolve;
  });
  const origin = await receiver.start((request, response) => {
    void (async () => {
      seen.push(await readRequestBody(request));
      finish = () => {
        response.statusCode = 503;
        response.end();
      };
      received();
    })();
  });
  onTestFinished(async () => {
    finish();
    await receiver.close();
  });
  return { seen, first, origin, finish: () => finish() };
}

test("exports only sanitized server-failure metadata and drops events under backpressure", async () => {
  const ingest = await unavailableIngest();
  const warnings: string[] = [];
  const reporter = createSentryReporter({
    endpoint: `${ingest.origin}/api/2/envelope/`,
    publicKey: "a".repeat(32),
    deadlineMs: 1_000,
    release,
    warn: (message) => warnings.push(message),
    eventId: () => "c".repeat(32),
  });
  const api = createApi(undefined, { release, sentry: reporter });
  api.get("/explodes", () => {
    throw new Error("synthetic-private-error");
  });
  onTestFinished(() => api.close());
  const result = await api.inject({
    method: "GET",
    url: "/explodes?private=synthetic-value",
    headers: { "x-request-id": requestId },
  });
  expect(result.statusCode).toBe(500);
  await ingest.first;
  reporter.capture("synthetic-extra", 503);
  ingest.finish();
  await reporter.close();
  expect(ingest.seen).toHaveLength(1);
  expect(ingest.seen[0]).toContain(`"request_id":"${requestId}"`);
  expect(ingest.seen[0]).toContain(`"release":"${release}"`);
  expect(ingest.seen[0]).not.toContain("synthetic-private-error");
  expect(ingest.seen[0]).not.toContain("synthetic-value");
  expect(warnings).toEqual(["Sentry delivery unavailable"]);
});

test("shutdown drains an unavailable ingest request within the transport deadline", async () => {
  const ingest = await unavailableIngest();
  const warnings: string[] = [];
  const reporter = createSentryReporter({
    endpoint: `${ingest.origin}/api/2/envelope/`,
    publicKey: "a".repeat(32),
    deadlineMs: 500,
    release,
    warn: (message) => warnings.push(message),
  });
  reporter.capture(requestId, 503);
  await reporter.close();
  expect(warnings).toEqual(["Sentry delivery unavailable"]);
  expect(ingest.seen).toHaveLength(1);
});

test("reports a rate-limiter outage with a fixed warning and no request data", async () => {
  const ingest = await unavailableIngest();
  const reporter = createSentryReporter({
    endpoint: `${ingest.origin}/api/2/envelope/`,
    publicKey: "a".repeat(32),
    deadlineMs: 1_000,
    release,
    environment: "staging",
    warn: () => undefined,
    eventId: () => "c".repeat(32),
  });
  reporter.captureRateLimitUnavailable();
  await ingest.first;
  ingest.finish();
  await reporter.close();

  expect(ingest.seen[0]?.split("\n")[2]).toBe(
    JSON.stringify({
      event_id: "c".repeat(32),
      platform: "node",
      release,
      environment: "staging",
      level: "warning",
      message: "RATE_LIMIT_UNAVAILABLE",
    }),
  );
});
