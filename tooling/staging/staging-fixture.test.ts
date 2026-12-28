import { expect, test } from "vitest";
import {
  build,
  captureOutput,
  inventory,
  issuerHost,
  parseJsonc,
  targetEnv,
  workerDeploy,
} from "./staging-fixture.ts";

test("supplies a synthetic value for every secret of every staging target", () => {
  const names = ["api", "migration", "objects", "site", "workspace"] as const;
  expect(Object.keys(inventory.targets).sort()).toEqual([...names].sort());
  for (const name of names) {
    const env: Readonly<Record<string, unknown>> = targetEnv(name);
    const missing = inventory.targets[name].secrets.filter((secret) => typeof env[secret] !== "string");
    expect(missing, name).toEqual([]);
  }
  expect(inventory.targets.api.env["CLERK_ISSUER"]).toBe(`https://${issuerHost}`);
  expect(workerDeploy).toEqual({ RELEASE_IDENTITY: build });
});

test("reads generated JSONC with comment lines and trailing commas", () => {
  expect(parseJsonc('// header\n{\n  "vars": {\n    "A": "1",\n  },\n}\n')).toEqual({ vars: { A: "1" } });
});

test("captures stdout and stderr separately while a test runs", () => {
  const { out, err } = captureOutput();
  process.stdout.write("printed");
  process.stderr.write("warned");
  expect([out, err]).toEqual([["printed"], ["warned"]]);
});
