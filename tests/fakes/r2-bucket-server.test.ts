import { safeFetch } from "@acme/http";
import { presignObjectUrl } from "@acme/storage";
import { afterEach, expect, test } from "vitest";
import { createFakeR2Server } from "./r2-bucket-server.ts";

const credentials = { accessKeyId: "bucket-key", secretAccessKey: "bucket-secret" };
const signedAt = Date.UTC(2026, 11, 25, 12, 0, 0);
let nowMs = signedAt;
const server = createFakeR2Server({ now: () => nowMs, buckets: [{ name: "fixture-bucket", credentials }] });
afterEach(async () => {
  await server.close();
  nowMs = signedAt;
});

function sign(method: "GET" | "PUT", path: string, secretAccessKey = credentials.secretAccessKey) {
  return presignObjectUrl({
    method,
    url: new URL(path, server.endpoint),
    region: "auto",
    credentials: { ...credentials, secretAccessKey },
    nowMs: signedAt,
    expiresInSeconds: 10,
  });
}

async function status(url: string, method: "GET" | "PUT" = "GET") {
  const body = method === "PUT" ? { body: new Uint8Array([1]) } : {};
  const result = await safeFetch(url, { method, raw: true, deadlineMs: 5_000, maxAttempts: 1, ...body });
  return result.isOk() ? result.value.status : result.error._tag === "UpstreamFailure" ? result.error.status : 0;
}

test("serves only requests signed by the addressed bucket's credentials before expiry", async () => {
  await server.start();
  expect(await status(sign("PUT", "/fixture-bucket/a/b"), "PUT")).toBe(200);
  expect(server.objectKeys("fixture-bucket")).toEqual(["a/b"]);
  expect(await status(sign("GET", "/fixture-bucket/a/b", "wrong-secret"))).toBe(403);
  expect(await status(sign("PUT", "/fixture-bucket/a/b"))).toBe(403);
  expect(await status(sign("GET", "/missing-bucket/a/b"))).toBe(404);
  expect(await status(sign("GET", "/fixture-bucket/a/c"))).toBe(404);
  nowMs = signedAt + 10_000;
  expect(await status(sign("GET", "/fixture-bucket/a/b"))).toBe(403);
});

test("injects one failure after the requested number of matching successes", async () => {
  await server.start();
  server.failNext("PUT", 500, 1);
  const url = sign("PUT", "/fixture-bucket/a/b");
  expect([await status(url, "PUT"), await status(url, "PUT"), await status(url, "PUT")]).toEqual([200, 500, 200]);
  expect(server.requests.map((request) => request.status)).toEqual([200, 500, 200]);
});

test("holds the next request of one method before answering it", async () => {
  await server.start();
  expect(await status(sign("PUT", "/fixture-bucket/slow"), "PUT")).toBe(200);
  server.delayNext("GET", 300);
  const url = sign("GET", "/fixture-bucket/slow");
  const timedOut = await safeFetch(url, { raw: true, deadlineMs: 50, maxAttempts: 1 });
  expect(timedOut.isErr() && timedOut.error._tag).toBe("TimeoutFailure");
  expect(await status(url)).toBe(200);
});

// R2 conditional writes follow S3: https://developers.cloudflare.com/r2/api/s3/api/
// and https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html
test("honors If-None-Match and If-Match on writes and returns the stored ETag on reads", async () => {
  await server.start();
  const put = async (body: number, headers: Record<string, string>) => {
    const result = await safeFetch(sign("PUT", "/fixture-bucket/copy"), {
      method: "PUT",
      raw: true,
      deadlineMs: 5_000,
      maxAttempts: 1,
      headers,
      body: new Uint8Array([body]),
    });
    return result.isOk() ? result.value.status : result.error._tag === "UpstreamFailure" ? result.error.status : 0;
  };
  const etag = async () => {
    const result = await safeFetch(sign("GET", "/fixture-bucket/copy"), {
      raw: true,
      deadlineMs: 5_000,
      maxAttempts: 1,
    });
    return result.isOk() ? result.value.headers.get("etag") : undefined;
  };
  expect(await put(1, { "if-match": '"absent"' })).toBe(404);
  expect(await put(1, { "if-none-match": "*" })).toBe(200);
  expect(await put(2, { "if-none-match": "*" })).toBe(412);
  const first = await etag();
  expect(first).toBe('"55a54008ad1ba589aa210d2629c1df41"');
  expect(await put(3, { "if-match": '"stale"' })).toBe(412);
  expect(await put(3, { "if-match": first ?? "" })).toBe(200);
  expect(await put(4, { "if-match": first ?? "" })).toBe(412);
  expect(await etag()).toBe('"8666683506aacd900bbd5a74ac4edf68"');
});
