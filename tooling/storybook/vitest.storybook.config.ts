/// <reference lib="dom" />
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { fileURLToPath } from "node:url";
import { defineConfig, type TestProjectConfiguration } from "vitest/config";

const configDir = fileURLToPath(new URL("../../packages/ui/.storybook", import.meta.url));

/** Runs the stories that carry `tag` in Chromium. */
function storyProject(name: string, tag: string, provider: ReturnType<typeof playwright>) {
  return {
    plugins: [storybookTest({ configDir, tags: { include: [tag] } })],
    test: { name, browser: { enabled: true, headless: true, provider, instances: [{ browser: "chromium" }] } },
  } satisfies TestProjectConfiguration;
}

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

export default defineConfig({
  test: {
    // More files at once can push the first story in each past its timeout while the browser starts.
    maxWorkers: 2,
    projects: [
      storyProject("storybook", "test", playwright()),
      storyProject("storybook-phone", "phone", playwright({ contextOptions: phone })),
    ],
  },
});
