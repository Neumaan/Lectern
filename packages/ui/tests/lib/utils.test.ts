import { expect, test } from "vitest";
import { cn } from "../../index.ts";

test("merges Tailwind classes cleanly without keeping conflicting utilities", () => {
  expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  expect(cn("text-sm", undefined, "font-medium")).toBe("text-sm font-medium");
});
