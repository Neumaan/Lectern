import { randomUUID } from "node:crypto";
import { safeFetch } from "@acme/http";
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
export type SentryReporter = { capture(requestId: string, status: number): void; close(): Promise<void> };
const uuid = z.uuid();

async function deliver(options: SentryOptions, id: string, requestId: string, status: number) {
  const body = [
    JSON.stringify({ event_id: id }),
    JSON.stringify({ type: "event" }),
    JSON.stringify({
      event_id: id,
      platform: "node",
      level: "error",
      release: options.release,
      message: `HTTP ${status}`,
      environment: options.environment,
      tags: { request_id: uuid.safeParse(requestId).data, status: String(status) },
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
  async function send(requestId: string, status: number) {
    try {
      await deliver(options, eventId(), requestId, status);
    } finally {
      inFlight = undefined;
    }
  }
  return {
    capture(requestId, status) {
      if (closing || inFlight !== undefined || status < 500) return;
      inFlight = send(requestId, status);
    },
    async close() {
      closing = true;
      await inFlight;
    },
  };
}
