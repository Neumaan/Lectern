// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Slider, ToggleGroup, ToggleGroupItem, toggleVariants } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders multi-thumb Slider, ToggleGroupItem context and toggleVariants", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <div>
      <Slider aria-label="Range" defaultValue={[15, 75]} orientation="vertical" />
      <ToggleGroup aria-label="Format" orientation="vertical" size="lg" variant="outline">
        <ToggleGroupItem value="bold">Bold</ToggleGroupItem>
        <ToggleGroupItem size="sm" value="italic">
          Italic
        </ToggleGroupItem>
      </ToggleGroup>
    </div>,
  );
  const slider = screen.getByRole("group", { name: "Range" });
  expect(slider.getAttribute("data-orientation")).toBe("vertical");
  const ranges = Array.from(slider.querySelectorAll('input[type="range"]'));
  expect(ranges).toHaveLength(2);
  expect(ranges[0]?.getAttribute("value")).toBe("15");
  expect(ranges[0]?.getAttribute("aria-label")).toBe("Range thumb 1");
  expect(ranges[1]?.getAttribute("value")).toBe("75");
  expect(ranges[1]?.getAttribute("aria-label")).toBe("Range thumb 2");
  const bold = screen.getByRole("button", { name: "Bold" });
  const italic = screen.getByRole("button", { name: "Italic" });
  expect(bold.getAttribute("data-slot")).toBe("toggle-group-item");
  expect(bold.getAttribute("data-variant")).toBe("outline");
  expect(bold.getAttribute("data-size")).toBe("lg");
  expect(italic.getAttribute("data-size")).toBe("sm");
  expect(toggleVariants({ variant: "outline", size: "sm" })).toContain("border-input");
  await user.click(bold);
  expect(bold.getAttribute("aria-pressed")).toBe("true");
});
