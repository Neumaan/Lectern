import { expect, test } from "vitest";
import config from "./main.ts";

test("configures Storybook react-vite with addon-a11y, addon-vitest and public story glob", () => {
  expect(config.stories).toEqual(["../stories/**/*.stories.@(ts|tsx)"]);
  expect(config.addons).toEqual(["@storybook/addon-a11y", "@storybook/addon-vitest"]);
});
