import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { limitEnvName, limitKeysFor } from "@acme/config";
import { expect, test } from "vitest";
import { z } from "zod";

const turboSchema = z.object({ tasks: z.object({ build: z.object({ env: z.array(z.string()) }) }) });

// Turbo hides an undeclared variable from the build and serves a cached build when it changes.
test("the build declares every limit and release variable that the site and workspace builds read", () => {
  const path = fileURLToPath(new URL("../../turbo.json", import.meta.url));
  const { env } = turboSchema.parse(JSON.parse(readFileSync(path, "utf8"))).tasks.build;
  const limits = [...limitKeysFor("http"), ...limitKeysFor("workspaceAccess")].map(limitEnvName);
  expect(limits).toContain("THEME_COOKIE_MAX_AGE_SECONDS");
  const read = [...limits, "RELEASE_IDENTITY", "VITE_CLERK_PUBLISHABLE_KEY"];
  expect(read.filter((name) => !env.includes(name))).toEqual([]);
});
