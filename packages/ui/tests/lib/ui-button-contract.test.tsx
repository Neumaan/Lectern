// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Button, buttonVariants } from "../../index.ts";

afterEach(cleanup);

function buttonClasses(name: string) {
  return screen.getByRole("button", { name }).className;
}

test("renders default Button with all base, default variant and default size classes", () => {
  render(<Button>Save</Button>);
  const className = buttonClasses("Save");
  expect(className).toContain(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors select-none",
  );
  expect(className).toContain(
    "disabled:pointer-events-none disabled:bg-disabled-bg disabled:text-disabled-foreground",
  );
  expect(className).toContain(
    "data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground",
  );
  expect(className).toContain("[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4");
  expect(className).toContain(
    "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
  );
  expect(className).toContain(
    "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed",
  );
  expect(className).toContain("h-9 px-4 py-2");
});

test("applies every Button variant class string", () => {
  render(
    <div>
      <Button variant="outline">Outline</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="destructive">Destructive</Button>
      <Button variant="link">Link</Button>
    </div>,
  );
  expect(buttonClasses("Outline")).toContain(
    "border border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
  );
  expect(buttonClasses("Secondary")).toContain("bg-secondary text-secondary-foreground hover:bg-secondary-hover");
  expect(buttonClasses("Ghost")).toContain("text-foreground hover:bg-accent hover:text-accent-foreground");
  expect(buttonClasses("Destructive")).toContain("bg-destructive text-destructive-foreground hover:opacity-90");
  expect(buttonClasses("Link")).toContain("text-link underline-offset-4 hover:text-link-hover hover:underline");
});

test("applies every Button size class string", () => {
  render(
    <div>
      <Button size="xs">Extra small</Button>
      <Button size="sm">Small</Button>
      <Button size="default">Default size</Button>
      <Button size="lg">Large</Button>
      <Button size="icon-xs" aria-label="Icon extra small">
        a
      </Button>
      <Button size="icon-sm" aria-label="Icon small">
        b
      </Button>
      <Button size="icon" aria-label="Icon medium">
        c
      </Button>
      <Button size="icon-lg" aria-label="Icon large">
        d
      </Button>
    </div>,
  );
  expect(buttonClasses("Extra small")).toContain("h-6 gap-1 rounded-sm px-2 text-xs");
  expect(buttonClasses("Small")).toContain("h-8 gap-1.5 rounded-sm px-3 text-sm");
  expect(buttonClasses("Default size")).toContain("h-9 px-4 py-2");
  expect(buttonClasses("Large")).toContain("h-10 px-6 text-base");
  expect(buttonClasses("Icon extra small")).toContain("size-6 rounded-sm");
  expect(buttonClasses("Icon small")).toContain("size-8 rounded-sm");
  expect(buttonClasses("Icon medium")).toContain("size-9");
  expect(buttonClasses("Icon large")).toContain("size-10");
});

test("forwards props, custom className and click handlers through Button", () => {
  let clicks = 0;
  const { getByRole } = render(
    <Button aria-label="Submit form" className="custom-button" onClick={() => (clicks += 1)} type="submit">
      Submit
    </Button>,
  );
  const button = getByRole("button", { name: "Submit form" });
  fireEvent.click(button);
  expect(clicks).toBe(1);
  expect(button.getAttribute("type")).toBe("submit");
  expect(button.className).toContain("custom-button");
  expect(button.className).toContain(
    "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed",
  );
  expect(button.className).toContain("h-9 px-4 py-2");
});

test("exposes combined variant and size classes through buttonVariants", () => {
  expect(buttonVariants({ variant: "destructive", size: "lg" })).toContain(
    "bg-destructive text-destructive-foreground hover:opacity-90",
  );
  expect(buttonVariants({ variant: "link", size: "xs" })).toContain(
    "text-link underline-offset-4 hover:text-link-hover hover:underline",
  );
  expect(buttonVariants({ variant: "link", size: "xs" })).toContain("h-6 gap-1 rounded-sm px-2 text-xs");
});
