import { get as httpGet } from "node:http";
import { setTimeout } from "node:timers/promises";
import { limitsFor, parseLimitsEnv } from "@acme/config";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { createEventStateSource } from "./event-stream.ts";
import { EVENT_STATE_PATH, EVENT_STREAM_PATH } from "./event-stream-routes.ts";
import { createApi } from "./index.ts";

type SseFrame = { readonly id: number; readonly event: string; readonly data: unknown };

const eventStateSchema = z.object({
  cursor: z.number().int().min(0),
  state: z.object({ step: z.string(), completed: z.number().int().min(0) }),
});

function parseFrame(block: string): SseFrame | undefined {
  const lines = block.split("\n").filter(Boolean);
  if (lines.length === 0) return undefined;
  const idLine = lines.find((line) => line.startsWith("id: "));
  const eventLine = lines.find((line) => line.startsWith("event: "));
  const dataLine = lines.find((line) => line.startsWith("data: "));
  if (!idLine || !eventLine || !dataLine) return undefined;
  return {
    id: Number(idLine.slice(4)),
    event: eventLine.slice(7),
    data: JSON.parse(dataLine.slice(6)),
  };
}

function openSseClient(url: string, headers: Record<string, string> = {}) {
  const frames: SseFrame[] = [];
  const waiters: Array<() => void> = [];
  const ended = Promise.withResolvers<undefined>();
  let buffer = "";
  const req = httpGet(url, { headers }, (res) => {
    res.setEncoding("utf8");
    res.on("end", () => ended.resolve(undefined));
    res.on("data", (chunk: string) => {
      buffer += chunk;
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const frame = parseFrame(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        if (frame) {
          frames.push(frame);
          for (const notify of waiters.splice(0)) notify();
        }
        boundary = buffer.indexOf("\n\n");
      }
    });
  });
  return {
    ended: ended.promise,
    async waitForCount(count: number) {
      while (frames.length < count) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
        });
      }
      return frames.slice(0, count);
    },
    close() {
      req.destroy();
    },
  };
}

async function startStreamApi(replayHistory = "2") {
  const history = limitsFor("eventStream", parseLimitsEnv({ EVENT_REPLAY_HISTORY: replayHistory }));
  const source = createEventStateSource({ step: "idle", completed: 0 }, history);
  const api = createApi(undefined, { eventStreamSource: source });
  const address = await api.listen({ host: "127.0.0.1", port: 0 });
  onTestFinished(() => api.close());
  return { api, source, origin: address };
}

test("replays missed events after reconnect within retention window", async () => {
  const { source, origin } = await startStreamApi("2");
  const firstClient = openSseClient(`${origin}${EVENT_STREAM_PATH}`);
  try {
    const [initial] = await firstClient.waitForCount(1);
    expect(initial).toEqual({ id: 0, event: "state", data: { cursor: 0, state: { step: "idle", completed: 0 } } });
    source.publish({ step: "outline", completed: 1 });
    const [, firstUpdate] = await firstClient.waitForCount(2);
    expect(firstUpdate).toEqual({
      id: 1,
      event: "update",
      data: { cursor: 1, state: { step: "outline", completed: 1 } },
    });
  } finally {
    firstClient.close();
  }

  source.publish({ step: "writing", completed: 2 });
  source.publish({ step: "review", completed: 3 });
  const reconnected = openSseClient(`${origin}${EVENT_STREAM_PATH}`, { "last-event-id": "1" });
  try {
    const missed = await reconnected.waitForCount(2);
    expect(missed.map((frame) => frame.id)).toEqual([2, 3]);
    expect(missed.map((frame) => frame.event)).toEqual(["update", "update"]);
    source.publish({ step: "done", completed: 4 });
    const afterReconnect = await reconnected.waitForCount(3);
    expect(afterReconnect[2]).toEqual({
      id: 4,
      event: "update",
      data: { cursor: 4, state: { step: "done", completed: 4 } },
    });
  } finally {
    reconnected.close();
  }
}, 30_000);

test("resets on expired cursor, resumes live delivery, and converges with polling", async () => {
  const { api, source, origin } = await startStreamApi("2");
  source.publish({ step: "outline", completed: 1 });
  source.publish({ step: "writing", completed: 2 });
  source.publish({ step: "review", completed: 3 });
  source.publish({ step: "done", completed: 4 });
  const expired = openSseClient(`${origin}${EVENT_STREAM_PATH}?cursor=1`);
  try {
    const [resetFrame] = await expired.waitForCount(1);
    expect(resetFrame).toEqual({
      id: 4,
      event: "state",
      data: { cursor: 4, state: { step: "done", completed: 4 } },
    });
    const polled = await api.inject({ method: "GET", url: EVENT_STATE_PATH });
    expect([polled.statusCode, polled.headers["cache-control"]]).toEqual([200, "no-store"]);
    expect(eventStateSchema.parse(polled.json())).toEqual(eventStateSchema.parse(resetFrame?.data));

    source.publish({ step: "archived", completed: 5 });
    const [, resumed] = await expired.waitForCount(2);
    expect(resumed).toEqual({
      id: 5,
      event: "update",
      data: { cursor: 5, state: { step: "archived", completed: 5 } },
    });
  } finally {
    expired.close();
  }
}, 30_000);

test("keeps event stream routes disabled unless explicitly configured", async () => {
  const api = createApi();
  try {
    expect((await api.inject(EVENT_STATE_PATH)).statusCode).toBe(404);
    expect((await api.inject(EVENT_STREAM_PATH)).statusCode).toBe(404);
  } finally {
    await api.close();
  }
});

test("ends an open event stream during shutdown", async () => {
  const { api, origin } = await startStreamApi();
  const client = openSseClient(`${origin}${EVENT_STREAM_PATH}`);
  const timer = new AbortController();
  try {
    const [initial] = await client.waitForCount(1);
    expect(initial?.event).toBe("state");
    const stopped = await Promise.race([
      Promise.all([client.ended, api.close()]).then(() => "closed"),
      setTimeout(3_000, "still open", { signal: timer.signal }),
    ]);
    expect(stopped).toBe("closed");
  } finally {
    timer.abort();
    client.close();
  }
});
