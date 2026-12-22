import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "./fetch-harness.ts";

const harness = createFetchHarness();

afterEach(() => {
  harness.reset();
  harness.restore();
});

test("counts calls, serves configured responses, resets, and restores global fetch", async () => {
  const previous = globalThis.fetch;
  harness.install();
  const fallback = await fetch("http://127.0.0.1/unconfigured");
  expect(fallback.status).toBe(500);
  expect(harness.callCount).toBe(1);

  harness.respondWith(() => new Response("ok", { status: 200 }));
  const ok = await fetch("http://127.0.0.1/configured");
  expect(ok.status).toBe(200);
  expect(await ok.text()).toBe("ok");
  expect(harness.callCount).toBe(2);

  harness.reset();
  expect(harness.callCount).toBe(0);
  harness.restore();
  expect(globalThis.fetch).toBe(previous);
});
