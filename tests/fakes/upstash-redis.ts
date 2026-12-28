import type { IncomingMessage, ServerResponse } from "node:http";
import { createLocalHttpServerHarness, readRequestBody } from "./local-http-server.ts";

// The Upstash Redis REST API (https://upstash.com/docs/redis/features/restapi): POST / with a JSON command array
// and `Authorization: Bearer <token>`, answered with {"result": ...} or {"error": ...}. It models only EVAL of the
// rate-limit script with one key and <nowMs> <windowMs> <limit>; the Lua body runs only against live Upstash.

/** `failing` answers 503. `stalled` holds each response open, so callers hit their deadline, until `close`. */
export type UpstashAvailability = "available" | "failing" | "stalled";

type Window = { hits: number[]; expiresAt: number };
type Reply = [status: number, body: unknown];
type Store = { windows: Map<string, Window>; commands: string[][] };

function parseCommand(body: string): string[] | undefined {
  try {
    const command: unknown = JSON.parse(body);
    if (Array.isArray(command) && command.every((part) => typeof part === "string")) return command;
  } catch {
    // A body that is not JSON gets the same error reply as a malformed command.
  }
  return undefined;
}

/** A sliding-window log: drop hits at or before `now - windowMs`, then add one hit if there is room. */
function slide(windows: Map<string, Window>, serverNow: number, key: string, args: readonly number[]) {
  const [now = 0, windowMs = 0, limit = 0] = args;
  const window = windows.get(key);
  const live = window && window.expiresAt > serverNow ? window.hits.filter((hit) => hit > now - windowMs) : [];
  if (live.length < limit) {
    windows.set(key, { hits: [...live, now], expiresAt: serverNow + windowMs });
    return [1, 0];
  }
  if (window) windows.set(key, { ...window, hits: live });
  return [0, Math.min(...live) + windowMs - now];
}

function evaluate(store: Store, serverNow: number, command: string[] | undefined): Reply {
  if (!command) return [400, { error: "ERR failed to parse command" }];
  store.commands.push(command);
  const [name, script = "", keyCount, key = "", ...rest] = command;
  const args = rest.map(Number);
  const counted = args.length === 3 && args.every((value) => Number.isSafeInteger(value));
  if (name?.toUpperCase() !== "EVAL" || !script.includes("ZREMRANGEBYSCORE") || keyCount !== "1" || !counted) {
    return [400, { error: "ERR unsupported command" }];
  }
  return [200, { result: slide(store.windows, serverNow, key, args) }];
}

export function createUpstashRedisFake(options: { token: string; clock: () => number }) {
  const server = createLocalHttpServerHarness();
  const store: Store = { windows: new Map(), commands: [] };
  const stalled = new Set<ServerResponse>();
  let availability: UpstashAvailability = "available";

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const body = await readRequestBody(req);
    let reply: Reply;
    if (req.headers.authorization !== `Bearer ${options.token}`) reply = [401, { error: "Unauthorized" }];
    else if (availability === "stalled") return void stalled.add(res);
    else if (availability === "failing") reply = [503, { error: "Service Unavailable" }];
    else if (req.method !== "POST" || req.url !== "/") reply = [404, { error: "Not Found" }];
    else reply = evaluate(store, options.clock(), parseCommand(body));
    res.writeHead(reply[0], { "content-type": "application/json" }).end(JSON.stringify(reply[1]));
  }

  return {
    commands: store.commands,
    setAvailability: (next: UpstashAvailability) => void (availability = next),
    start: () => server.start((req, res) => void handle(req, res)),
    async close() {
      for (const res of stalled) res.destroy();
      stalled.clear();
      availability = "available";
      await server.close();
    },
  };
}
