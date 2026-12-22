import { expect, test } from "vitest";
import config from "./vitest.storybook.config.ts";

test("configures Vitest browser mode for Storybook with Playwright Chromium", () => {
  expect(config.test?.name).toBe("storybook");
  expect(config.test?.browser?.enabled).toBe(true);
  expect(config.test?.browser?.headless).toBe(true);
  expect(config.test?.browser?.instances).toEqual([{ browser: "chromium" }]);
  expect(Array.isArray(config.plugins)).toBe(true);
  expect(config.plugins).toHaveLength(1);
  expect(config.plugins?.[0]).toBeInstanceOf(Promise);
});
