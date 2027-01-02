import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("contact route delegates copy and support data without inline template literals", () => {
  const source = readFileSync(new URL("./contact.astro", import.meta.url), "utf8");
  expect(source).toContain("buildContactPageModel({ supportEmail: builtSettings.supportEmail })");
  expect(source).toContain("CONTACT_PAGE_COPY");
  expect(findLiterals("contact.astro", source)).toEqual([]);
});
