// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Button, cn } from "../../index.ts";

afterEach(cleanup);

test("merges conflicting Tailwind utility classes through cn", () => {
  expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  expect(cn("text-sm", undefined, false, "font-medium")).toBe("text-sm font-medium");
});

test("exposes shared focus ring classes on public Button controls", () => {
  render(<Button>Action</Button>);
  const button = screen.getByRole("button", { name: "Action" });
  expect(button.className).toContain("outline-none focus-visible:outline-2 focus-visible:outline-offset-2");
  expect(button.className).toContain("focus-visible:outline-ring");
});
