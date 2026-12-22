// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Button, buttonVariants } from "../../index.ts";

afterEach(cleanup);

test("renders all six Button variants and eight sizes", () => {
  const variants = ["default", "outline", "secondary", "ghost", "destructive", "link"] as const;
  const sizes = ["xs", "sm", "default", "lg", "icon-xs", "icon-sm", "icon", "icon-lg"] as const;
  render(
    <div>
      {variants.map((variant) => (
        <Button key={variant} variant={variant}>
          {variant}
        </Button>
      ))}
      {sizes.map((size) => (
        <Button key={size} aria-label={size.startsWith("icon") ? `icon-${size}` : undefined} size={size}>
          {size}
        </Button>
      ))}
    </div>,
  );
  expect(screen.getAllByRole("button")).toHaveLength(14);
  expect(buttonVariants({ variant: "destructive", size: "lg" })).toContain("bg-destructive");
  expect(buttonVariants({ variant: "link", size: "xs" })).toContain("underline-offset-4");
});
