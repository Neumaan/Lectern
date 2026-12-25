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
  const result = await safeFetch(url, { method, raw: true, maxAttempts: 1, ...body });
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
