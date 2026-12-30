import { afterAll, expect, test } from "vitest";
import { clearLeftoverTimers } from "./leftover-timers.ts";

const fired: string[] = [];

clearLeftoverTimers();

afterAll(async () => {
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(fired).toEqual(["awaited"]);
});

test("runs the timers a test waits for and clears the ones it leaves behind", async () => {
  setTimeout(() => fired.push("left behind"), 20);
  await new Promise<void>((resolve) => {
    setTimeout(() => {
      fired.push("awaited");
      resolve();
    }, 1);
  });
  expect(fired).toEqual(["awaited"]);
});
