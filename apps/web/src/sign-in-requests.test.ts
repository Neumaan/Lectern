// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useSignInRequests } from "./sign-in-requests.ts";

test("runs one request at a time and keeps the problem it ended with", async () => {
  const { result } = renderHook(() => useSignInRequests(undefined));
  const started: string[] = [];
  let finish: (outcome: "incorrect") => void = () => undefined;
  act(() => {
    void result.current.run("verify", () => {
      started.push("first");
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    void result.current.run("resend", () => {
      started.push("second");
      return Promise.resolve(undefined);
    });
  });
  expect([started, result.current.pending]).toEqual([["first"], "verify"]);
  await act(() => {
    finish("incorrect");
    return Promise.resolve();
  });
  expect([result.current.pending, result.current.problem, result.current.googleProblem]).toEqual([
    undefined,
    "incorrect",
    false,
  ]);
  act(() => result.current.reset());
  expect(result.current.problem).toBeUndefined();
});

test("shows a returning Google problem at the Google button and stays locked while the browser navigates", async () => {
  const { result } = renderHook(() => useSignInRequests("unavailable"));
  expect([result.current.problem, result.current.googleProblem]).toEqual(["unavailable", true]);
  await act(() => result.current.run("google", () => Promise.resolve("navigating")));
  expect([result.current.pending, result.current.problem]).toEqual(["google", undefined]);
});
