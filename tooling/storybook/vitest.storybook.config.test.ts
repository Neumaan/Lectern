import { expect, test } from "vitest";
import config from "./vitest.storybook.config.ts";

test("runs the stories in headless Chromium on a desktop and the touch stories on a phone", () => {
  const projects = config.test?.projects?.map((project) => {
    if (typeof project !== "object" || !("test" in project)) throw new Error("Expected inline projects.");
    const { name, browser } = project.test ?? {};
    return {
      name,
      enabled: browser?.enabled,
      headless: browser?.headless,
      instances: browser?.instances,
      context: browser?.provider?.options,
    };
  });
  expect(config.test?.maxWorkers).toBe(2);
  const browser = { enabled: true, headless: true, instances: [{ browser: "chromium" }] };
  expect(projects).toEqual([
    { name: "storybook", ...browser, context: {} },
    {
      name: "storybook-phone",
      ...browser,
      context: {
        contextOptions: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
      },
    },
  ]);
});
