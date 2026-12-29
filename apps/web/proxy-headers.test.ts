import { expect, test } from "vitest";
import {
  copyResponseHeaders,
  joinBodyChunks,
  pickHeaders,
  readCappedBody,
  visitorHeaders,
} from "./proxy-headers.ts";

const encoder = new TextEncoder();

function streamedPost(chunks: readonly string[], onCancel: () => void = () => undefined) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
    cancel: onCancel,
  });
  const init: RequestInit & { duplex: "half" } = { method: "POST", body, duplex: "half" };
  return new Request("https://app.example.test/forward", init);
}

test("picks only the allowed request headers that are present, keyed by the allowed name", () => {
  const source = new Headers({
    "Accept-Language": "de-DE",
    "X-Request-Id": "req-42",
    Cookie: "lectern_session=secret",
  });
  expect(pickHeaders(source, ["accept-language", "x-request-id", "authorization"])).toEqual({
    "accept-language": "de-DE",
    "x-request-id": "req-42",
  });
  expect(pickHeaders(source, [])).toEqual({});
});

test("copies only the allowed response headers into a fresh header set", () => {
  const upstream = new Headers({
    "content-type": "application/json",
    "set-cookie": "upstream=1",
    "x-request-id": "req-7",
  });
  const copied = copyResponseHeaders(upstream, ["content-type", "x-request-id", "retry-after"]);
  expect([...copied]).toEqual([
    ["content-type", "application/json"],
    ["x-request-id", "req-7"],
  ]);
  expect(copied.get("set-cookie")).toBeNull();
});

test("joins body chunks in order into one buffer of the given size", () => {
  const joined = joinBodyChunks([Uint8Array.of(1, 2), Uint8Array.of(), Uint8Array.of(3, 4, 5)], 5);
  expect([...joined]).toEqual([1, 2, 3, 4, 5]);
  expect(joined.byteLength).toBe(5);
});

test("names a visitor only when both the address and the secret are known", () => {
  expect(visitorHeaders({ address: "203.0.113.7", proxySecret: "shared-secret" })).toEqual({
    "x-workspace-client-address": "203.0.113.7",
    "x-workspace-proxy-secret": "shared-secret",
  });
  expect(visitorHeaders(undefined)).toEqual({});
});

test("reads a multi-chunk body up to and including the cap", async () => {
  const body = await readCappedBody(streamedPost(["ab", "cd"]), 4);
  expect(body instanceof Uint8Array ? new TextDecoder().decode(body) : body).toBe("abcd");
});

test("treats a missing or empty body as no body", async () => {
  expect(await readCappedBody(new Request("https://app.example.test/forward"), 4)).toBeUndefined();
  expect(await readCappedBody(streamedPost([]), 4)).toBeUndefined();
  const emptyPost = new Request("https://app.example.test/forward", { method: "POST", body: "" });
  expect(await readCappedBody(emptyPost, 4)).toBeUndefined();
});

test("refuses a declared content length over the cap without reading the body", async () => {
  const request = new Request("https://app.example.test/forward", {
    method: "POST",
    headers: { "content-length": "11" },
    body: "short",
  });
  expect(await readCappedBody(request, 10)).toBe("too-large");
  expect(request.bodyUsed).toBe(false);
});

test("cancels a streamed body as soon as it grows past the cap", async () => {
  const cancelled: string[] = [];
  const reply = await readCappedBody(
    streamedPost(["abc", "def", "ghi"], () => cancelled.push("cancelled")),
    5,
  );
  expect([reply, cancelled]).toEqual(["too-large", ["cancelled"]]);
});
