import { randomUUID } from "node:crypto";
import { safeFetch } from "@acme/http";
import { RATE_LIMIT_UNAVAILABLE } from "@acme/security";
import { z } from "zod";

type SentryOptions = {
  endpoint: string;
  publicKey: string;
  deadlineMs: number;
  release: string;
  environment?: string;
  warn(message: string): void;
  eventId?: () => string;
};
export type SentryReporter = {
  capture(requestId: string, status: number): void;
  captureRateLimitUnavailable(): void;
  captureBillingFindings(count: number): void;
  close(): Promise<void>;
};

type SentryEvent = {
  level: "error" | "warning";
  message: string;
  tags?: { request_id: string | undefined; status: string };
};
const uuid = z.uuid();

async function deliver(options: SentryOptions, id: string, event: SentryEvent) {
  const body = [
    JSON.stringify({ event_id: id }),
    JSON.stringify({ type: "event" }),
    JSON.stringify({
      event_id: id,
      platform: "node",
      release: options.release,
      environment: options.environment,
      ...event,
    }),
    "",
  ].join("\n");
  const result = await safeFetch(options.endpoint, {
    method: "POST",
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: options.deadlineMs,
    headers: {
      "content-type": "application/x-sentry-envelope",
      "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${options.publicKey}`,
    },
    body: new TextEncoder().encode(body),
  });
  if (result.isErr() || result.value.status < 200 || result.value.status >= 300) {
    options.warn("Sentry delivery unavailable");
  }
}

/** One in-flight report, no queue, no retries, and a bounded shutdown drain. */
export function createSentryReporter(options: SentryOptions): SentryReporter {
  let inFlight: Promise<void> | undefined;
  let closing = false;
  const eventId = options.eventId ?? (() => randomUUID().replaceAll("-", ""));
  async function send(event: SentryEvent) {
    try {
      await deliver(options, eventId(), event);
    } finally {
      inFlight = undefined;
    }
  }
  function captureEvent(event: SentryEvent) {
    if (!closing && inFlight === undefined) inFlight = send(event);
  }
  return {
    capture(requestId, status) {
      if (status < 500) return;
      captureEvent({
        level: "error",
        message: `HTTP ${status}`,
        tags: { request_id: uuid.safeParse(requestId).data, status: String(status) },
      });
    },
    captureRateLimitUnavailable() {
      captureEvent({ level: "warning", message: RATE_LIMIT_UNAVAILABLE });
    },
    captureBillingFindings(count) {
      if (count <= 0) return;
      captureEvent({
        level: "warning",
        message: `Billing findings: ${count}`,
      });
    },
    async close() {
      closing = true;
      await inFlight;
    },
  };
}
