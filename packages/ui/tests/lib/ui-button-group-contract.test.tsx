// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Button, ButtonGroup, ButtonGroupSeparator, ButtonGroupText, buttonGroupVariants } from "../../index.ts";

afterEach(cleanup);

test("renders horizontal ButtonGroup default classes and data attributes", () => {
  render(
    <ButtonGroup aria-label="Horizontal actions">
      <Button>One</Button>
    </ButtonGroup>,
  );
  const group = screen.getByRole("group", { name: "Horizontal actions" });
  expect(group.getAttribute("data-orientation")).toBe("horizontal");
  expect(group.getAttribute("data-slot")).toBe("button-group");
  const className = group.className;
  expect(className).toContain("flex w-fit items-stretch has-[>[data-slot=button-group]]:gap-2");
  expect(className).toContain(
    "[&>*:not([popover])]:focus-visible:relative [&>*:not([popover])]:focus-visible:z-10",
  );
  expect(className).toContain(
    "[&>*:not([popover],:first-child)]:rounded-s-none [&>*:not([popover],:first-child)]:border-s-0 [&>*:not([popover]):has(~:not([popover]))]:rounded-e-none",
  );
});

test("renders vertical ButtonGroup classes and exposes variant classes directly", () => {
  render(
    <ButtonGroup orientation="vertical">
      <Button>One</Button>
    </ButtonGroup>,
  );
  const className = screen.getByRole("group").className;
  expect(className).toContain(
    "flex-col [&>*:not([popover],:first-child)]:rounded-t-none [&>*:not([popover],:first-child)]:border-t-0 [&>*:not([popover]):has(~:not([popover]))]:rounded-b-none",
  );
  expect(buttonGroupVariants()).toContain("has-[>[data-slot=button-group]]:gap-2");
  expect(buttonGroupVariants({ orientation: "horizontal" })).toContain(
    "[&>*:not([popover],:first-child)]:rounded-s-none",
  );
  expect(buttonGroupVariants({ orientation: "vertical" })).toContain(
    "flex-col [&>*:not([popover],:first-child)]:rounded-t-none",
  );
});

test("renders ButtonGroupText with its slot, classes and custom className", () => {
  render(<ButtonGroupText className="extra-label">Mode</ButtonGroupText>);
  const label = screen.getByText("Mode");
  expect(label.getAttribute("data-slot")).toBe("button-group-text");
  const className = label.className;
  expect(className).toContain(
    "flex items-center gap-2 rounded-md border border-border bg-muted px-3 text-sm font-medium text-foreground",
  );
  expect(className).toContain("extra-label");
});

test("renders ButtonGroupSeparator with vertical default and horizontal override", () => {
  render(
    <div>
      <ButtonGroupSeparator aria-label="Default separator" />
      <ButtonGroupSeparator aria-label="Horizontal separator" orientation="horizontal" />
    </div>,
  );
  const vertical = screen.getByRole("separator", { name: "Default separator" });
  expect(vertical.getAttribute("aria-orientation")).toBe("vertical");
  expect(vertical.getAttribute("data-orientation")).toBe("vertical");
  expect(vertical.getAttribute("data-slot")).toBe("button-group-separator");
  expect(vertical.className).toContain(
    "relative m-0 self-stretch bg-border data-[orientation=horizontal]:h-px data-[orientation=vertical]:w-px",
  );
  const horizontal = screen.getByRole("separator", { name: "Horizontal separator" });
  expect(horizontal.getAttribute("aria-orientation")).toBe("horizontal");
  expect(horizontal.getAttribute("data-orientation")).toBe("horizontal");
});
