// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Badge, badgeVariants } from "../../index.ts";

afterEach(cleanup);

test("applies Badge data-variant and variant helper classes", () => {
  render(
    <div>
      <Badge>Published</Badge>
      <Badge variant="secondary">Draft</Badge>
      <Badge variant="outline">Archived</Badge>
    </div>,
  );
  expect(screen.getByText("Published").getAttribute("data-variant")).toBe("default");
  expect(screen.getByText("Draft").getAttribute("data-variant")).toBe("secondary");
  expect(screen.getByText("Archived").getAttribute("data-slot")).toBe("badge");
  expect(badgeVariants({ variant: "destructive" })).toContain("bg-destructive");
  expect(badgeVariants({ variant: "link" })).toContain("text-link");
});
