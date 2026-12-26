import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { decodeClerkPublishableKey } from "../../index.ts";

test("decodes the instance and Frontend API host from a publishable key", () => {
  expect(decodeClerkPublishableKey(`pk_test_${btoa("quiet-owl-12.clerk.accounts.dev$")}`)).toEqual({
    instance: "test",
    frontendApi: "quiet-owl-12.clerk.accounts.dev",
  });
  expect(decodeClerkPublishableKey(`pk_live_${btoa("clerk.owner-domain.example$")}`)).toEqual({
    instance: "live",
    frontendApi: "clerk.owner-domain.example",
  });
});

test.each([
  ["a secret key", "sk_test_secret"],
  ["a payload without the trailing marker", `pk_test_${btoa("clerk.example.test")}`],
  ["an empty host", `pk_test_${btoa("$")}`],
  ["a payload that is not base64", "pk_test_not*base64"],
  ["a truncated payload", "pk_test_Y2xlcmsu1"],
  ["no payload", "pk_test_"],
])("refuses %s", (_name, key) => {
  expect(decodeClerkPublishableKey(key)).toBeUndefined();
});

test("only the shared decoder decodes a publishable key", () => {
  const lib = new URL("../../lib/", import.meta.url);
  const decoders = readdirSync(lib).filter((file) => readFileSync(new URL(file, lib), "utf8").includes("atob("));
  expect(decoders).toEqual(["clerk-key.ts"]);
});
