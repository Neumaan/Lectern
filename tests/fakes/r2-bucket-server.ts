/// <reference types="node" />
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { presignObjectUrl, type ObjectBucketCredentials, type PresignInput } from "@acme/storage";
import { createLocalHttpServerHarness } from "./local-http-server.ts";

// An S3-compatible stand-in for one R2 account: every request must carry a valid, unexpired
// query signature from the credentials of the bucket it addresses, as R2 bucket-scoped tokens require.
type FakeR2Bucket = { name: string; credentials: ObjectBucketCredentials };
type Method = PresignInput["method"];
type Grant = { method: Method; bucket: FakeR2Bucket; key: string };

const methods: readonly string[] = ["GET", "HEAD", "PUT", "DELETE"] satisfies Method[];

function isMethod(value: string | undefined): value is Method {
  return methods.includes(value ?? "");
}

function parseAmzDate(value: string | null): number {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/u.exec(value ?? "");
  if (!match) return Number.NaN;
  const [, year, month, day, hour, minute, second] = match.map(Number);
  return Date.UTC(year ?? 0, (month ?? 1) - 1, day, hour, minute, second);
}

function readBody(req: IncomingMessage): Promise<Uint8Array> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
  });
}

function hasValidSignature(url: URL, method: Method, bucket: FakeR2Bucket, nowMs: number): boolean {
  const [accessKeyId, , region = ""] = (url.searchParams.get("X-Amz-Credential") ?? "").split("/");
  const signedAt = parseAmzDate(url.searchParams.get("X-Amz-Date"));
  const expiresInSeconds = Number(url.searchParams.get("X-Amz-Expires"));
  if (accessKeyId !== bucket.credentials.accessKeyId || !(nowMs < signedAt + expiresInSeconds * 1_000))
    return false;
  const expected = presignObjectUrl({
    method,
    url: new URL(url.pathname, url.origin),
    region,
    credentials: bucket.credentials,
    nowMs: signedAt,
    expiresInSeconds,
  });
  return new URL(expected).search === url.search;
}

function authorize(req: IncomingMessage, buckets: readonly FakeR2Bucket[], nowMs: number): Grant | number {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "invalid"}`);
  const [, bucketName = "", ...keyParts] = url.pathname.split("/");
  const bucket = buckets.find((candidate) => candidate.name === bucketName);
  const method = req.method;
  if (!bucket || !isMethod(method)) return 404;
  if (!hasValidSignature(url, method, bucket, nowMs)) return 403;
  return { method, bucket, key: keyParts.join("/") };
}

// A single-part S3 ETag is the quoted MD5 of the body.
const etagOf = (bytes: Uint8Array) => `"${createHash("md5").update(bytes).digest("hex")}"`;

// S3 conditional writes: If-None-Match "*" needs no object; If-Match needs the current ETag, or 404 when absent.
function preconditionStatus(existing: Uint8Array | undefined, req: IncomingMessage): number | undefined {
  if (req.headers["if-none-match"] === "*" && existing !== undefined) return 412;
  const ifMatch = req.headers["if-match"];
  if (ifMatch === undefined) return undefined;
  if (existing === undefined) return 404;
  return ifMatch === etagOf(existing) ? undefined : 412;
}

async function serve(stored: Map<string, Uint8Array>, grant: Grant, req: IncomingMessage, res: ServerResponse) {
  if (grant.method === "PUT") {
    const body = await readBody(req);
    const refused = preconditionStatus(stored.get(grant.key), req);
    if (refused !== undefined) return refused;
    stored.set(grant.key, body);
    return 200;
  }
  if (grant.method === "DELETE") {
    stored.delete(grant.key);
    return 204;
  }
  const bytes = stored.get(grant.key);
  if (!bytes) return 404;
  res.writeHead(200, { "content-length": String(bytes.byteLength), etag: etagOf(bytes) });
  res.end(grant.method === "GET" ? bytes : undefined);
  return 200;
}

type Failure = { method: string; status: number; skip: number };

function takeFailure(failures: Failure[], method: Method): number | undefined {
  const failure = failures.find((candidate) => candidate.method === method && candidate.skip-- === 0);
  if (failure) failures.splice(failures.indexOf(failure), 1);
  return failure?.status;
}

type ServerState = {
  options: { buckets: readonly FakeR2Bucket[]; now: () => number };
  objects: Map<string, Map<string, Uint8Array>>;
  requests: { method: string; bucket: string; status: number }[];
  failures: Failure[];
  delays: { method: string; ms: number }[];
};

async function respond(state: ServerState, req: IncomingMessage, res: ServerResponse) {
  const grant = authorize(req, state.options.buckets, state.options.now());
  if (typeof grant === "number") return { bucket: "", status: grant };
  const stored = state.objects.get(grant.bucket.name) ?? new Map<string, Uint8Array>();
  const status = takeFailure(state.failures, grant.method) ?? (await serve(stored, grant, req, res));
  return { bucket: grant.bucket.name, status };
}

async function handle(state: ServerState, req: IncomingMessage, res: ServerResponse) {
  const delay = state.delays.findIndex(({ method }) => method === req.method);
  if (delay !== -1) {
    const ms = state.delays.splice(delay, 1)[0]?.ms ?? 0;
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
  const { bucket, status } = await respond(state, req, res);
  state.requests.push({ method: req.method ?? "", bucket, status });
  if (!res.headersSent) {
    res.writeHead(status);
    res.end();
  }
}

export function createFakeR2Server(options: ServerState["options"]) {
  const harness = createLocalHttpServerHarness();
  const state: ServerState = {
    options,
    objects: new Map(options.buckets.map((bucket) => [bucket.name, new Map<string, Uint8Array>()])),
    requests: [],
    failures: [],
    delays: [],
  };
  let endpoint = "";
  return {
    requests: state.requests,
    get endpoint() {
      return endpoint;
    },
    objectKeys: (bucket: string) => [...(state.objects.get(bucket)?.keys() ?? [])].sort(),
    // Fails the matching request after `skip` successful ones of the same method.
    failNext(method: Method, status: number, skip = 0) {
      state.failures.push({ method, status, skip });
    },
    // Holds the next request of the method for `ms` before answering it.
    delayNext(method: Method, ms: number) {
      state.delays.push({ method, ms });
    },
    async start() {
      endpoint = await harness.start((req, res) => void handle(state, req, res));
      return endpoint;
    },
    async close() {
      await harness.close();
      for (const stored of state.objects.values()) stored.clear();
      state.requests.length = 0;
      state.failures.length = 0;
      state.delays.length = 0;
    },
  };
}

/** Fixed credentials for a fixture settings bucket. They are never real R2 credentials. */
export const settingsCredentials = { accessKeyId: "settings-copy-key", secretAccessKey: "settings-copy-secret" };

/** Starts a fake account with one bucket and returns the binding that addresses it. The caller closes it. */
export async function startFakeR2Bucket(name: string, credentials: ObjectBucketCredentials) {
  const server = createFakeR2Server({ now: Date.now, buckets: [{ name, credentials }] });
  const endpoint = await server.start();
  return { server, binding: { endpoint, bucket: name, credentials } };
}
