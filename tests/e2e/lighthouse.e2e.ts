import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";

const run = promisify(execFile);
const require = createRequire(import.meta.url);

test("Lighthouse meets the built-route score and timing budgets", async () => {
  test.setTimeout(720_000);
  const { stdout, stderr } = await run(
    process.execPath,
    [
      require.resolve("@lhci/cli/src/cli.js"),
      "autorun",
      "--config=config/lighthouserc.cjs",
      "--failOnUploadFailure",
    ],
    { timeout: 660_000, windowsHide: true },
  );
  await test.info().attach("lighthouse.log", { body: stdout + stderr, contentType: "text/plain" });
  expect(stdout).toContain("Done running autorun.");
});
