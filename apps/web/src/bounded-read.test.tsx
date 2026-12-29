// @vitest-environment jsdom
import { QueryClient, useQuery } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { boundedRead, useFallbackReport } from "./bounded-read.ts";

const deadlineMs = 40;
let reported: string[] = [];

beforeEach(() => {
  reported = [];
  vi.stubGlobal("__SHELL_DEADLINE_MS__", deadlineMs);
  vi.stubGlobal("reportError", (error: unknown) => reported.push(error instanceof Error ? error.message : "?"));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderRead(read: (signal: AbortSignal) => Promise<string>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Reader() {
    const result = useQuery(boundedRead(["shell"], read, "app name"), client);
    useFallbackReport("app name", result.error);
    return <p>{result.data ?? "default"}</p>;
  }
  return render(<Reader />);
}

test("shows an answer that arrives in time and reports nothing", async () => {
  const { container } = renderRead(() => Promise.resolve("Studio"));
  await waitFor(() => expect(container.textContent).toBe("Studio"));
  expect(reported).toEqual([]);
});

test("cancels a read that misses the deadline and reports the default it fell back to", async () => {
  const signals: AbortSignal[] = [];
  const { container } = renderRead((signal) => {
    signals.push(signal);
    return new Promise<string>(() => undefined);
  });
  await waitFor(() =>
    expect(reported).toEqual([
      "The page uses the default app name: the published app name did not arrive within 40 ms.",
    ]),
  );
  expect([container.textContent, signals.map((signal) => signal.aborted)]).toEqual(["default", [true]]);
});

test("reports a refused read without the provider's own error text", async () => {
  renderRead(() => Promise.reject(new Error("socket hang up")));
  await waitFor(() =>
    expect(reported).toEqual(["The page uses the default app name: the published value is unavailable."]),
  );
});
