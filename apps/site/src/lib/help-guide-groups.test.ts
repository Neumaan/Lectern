import { readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { helpGuideGroups } from "./help-guide-groups.ts";

test("lists every published Help guide once", () => {
  const files = readdirSync(new URL("../content/docs/help/", import.meta.url));
  const guides = files.filter((name) => name.endsWith(".md")).map((name) => name.slice(0, -3));
  expect(helpGuideGroups.flatMap(({ guides }) => guides).toSorted()).toEqual(guides.toSorted());
});
