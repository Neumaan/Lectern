/// <reference types="node" />
import type { IncomingMessage, ServerResponse } from "node:http";
import { presignObjectUrl, type ObjectBucketCredentials, type PresignInput } from "@acme/storage";
import { createLocalHttpServerHarness } from "./local-http-server.ts";

// An S3-compatible stand-in for one R2 account: every request must carry a valid, unexpired
// query signature from the credentials of the bucket it addresses, as R2 bucket-scoped tokens require.
export type FakeR2Bucket = { name: string; credentials: ObjectBucketCredentials };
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

async function serve(stored: Map<string, Uint8Array>, grant: Grant, req: IncomingMessage, res: ServerResponse) {
  if (grant.method === "PUT") {
    stored.set(grant.key, await readBody(req));
    return 200;
  }
  if (grant.method === "DELETE") {
    stored.delete(grant.key);
    return 204;
  }
  const bytes = stored.get(grant.key);
  if (!bytes) return 404;
  res.writeHead(200, { "content-length": String(bytes.byteLength) });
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
};

async function respond(state: ServerState, req: IncomingMessage, res: ServerResponse) {
  const grant = authorize(req, state.options.buckets, state.options.now());
  if (typeof grant === "number") return { bucket: "", status: grant };
  const stored = state.objects.get(grant.bucket.name) ?? new Map<string, Uint8Array>();
  const status = takeFailure(state.failures, grant.method) ?? (await serve(stored, grant, req, res));
  return { bucket: grant.bucket.name, status };
}

async function handle(state: ServerState, req: IncomingMessage, res: ServerResponse) {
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
    async start() {
      endpoint = await harness.start((req, res) => void handle(state, req, res));
      return endpoint;
    },
    async close() {
      await harness.close();
      for (const stored of state.objects.values()) stored.clear();
      state.requests.length = 0;
      state.failures.length = 0;
    },
  };
}
