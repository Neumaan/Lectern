// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Checkbox, RadioGroup, RadioGroupItem, Slider, Switch, Toggle, ToggleGroup } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders Checkbox and Switch classes", () => {
  renderWithUiKit(
    <div>
      <Checkbox aria-label="Enable export" />
      <Switch aria-label="Auto save" />
    </div>,
  );
  const checkbox = screen.getByRole("checkbox", { name: "Enable export" });
  expect(checkbox.getAttribute("data-slot")).toBe("checkbox");
  expect(checkbox.className).toBe(
    "flex size-5 shrink-0 items-center justify-center rounded-sm data-[checked]:border-primary data-[checked]:bg-primary data-[checked]:text-primary-foreground border border-input bg-input-bg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
  const switchControl = screen.getByRole("switch", { name: "Auto save" });
  expect(switchControl.className).toBe(
    "inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-input bg-muted p-0.5 transition-colors data-[checked]:border-primary data-[checked]:bg-primary outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
  expect(switchControl.querySelector("span")?.className).toBe(
    "size-4.5 rounded-full bg-surface-elevated transition-transform data-[checked]:translate-x-5 rtl:data-[checked]:-translate-x-5",
  );
});

test("renders Toggle, ToggleGroup, RadioGroup and RadioGroupItem classes", () => {
  renderWithUiKit(
    <div>
      <Toggle aria-label="Italic">Italic</Toggle>
      <ToggleGroup aria-label="Alignment">
        <Toggle value="center">Center</Toggle>
      </ToggleGroup>
      <RadioGroup aria-label="Visibility" defaultValue="private">
        <RadioGroupItem aria-label="Private" value="private" />
      </RadioGroup>
    </div>,
  );
  expect(screen.getByRole("button", { name: "Italic" }).getAttribute("data-slot")).toBe("toggle");
  expect(screen.getByRole("button", { name: "Italic" }).className).toBe(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors select-none hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:bg-disabled-bg disabled:text-disabled-foreground data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground data-[pressed]:bg-primary data-[pressed]:text-primary-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid border border-border bg-background text-foreground h-9 min-w-9 px-3 text-sm",
  );
  expect(screen.getByRole("group", { name: "Alignment" }).className).toBe(
    "inline-flex items-center gap-1 rounded-md bg-muted p-1 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch data-[disabled]:opacity-50",
  );
  expect(screen.getByRole("radiogroup", { name: "Visibility" }).className).toBe("grid gap-2");
  expect(screen.getByRole("radio", { name: "Private" }).className).toBe(
    "flex size-5 shrink-0 items-center justify-center rounded-full border border-input bg-input-bg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
});

test("toggles checked and pressed states on click", () => {
  renderWithUiKit(
    <div>
      <Checkbox aria-label="Allow copy" />
      <Switch aria-label="Compact mode" />
      <Toggle aria-label="Underline">Underline</Toggle>
    </div>,
  );
  const checkbox = screen.getByRole("checkbox", { name: "Allow copy" });
  fireEvent.click(checkbox);
  expect(checkbox.getAttribute("aria-checked")).toBe("true");
  const switchControl = screen.getByRole("switch", { name: "Compact mode" });
  fireEvent.click(switchControl);
  expect(switchControl.getAttribute("aria-checked")).toBe("true");
  const toggle = screen.getByRole("button", { name: "Underline" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
});

test("renders Slider structure and applies its exact classes", () => {
  renderWithUiKit(<Slider aria-label="Zoom" defaultValue={30} />);
  const slider = screen.getByRole("group", { name: "Zoom" });
  expect(slider.getAttribute("data-slot")).toBe("slider");
  expect(slider.className).toBe(
    "group/slider w-full py-2 data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-36 data-[orientation=vertical]:w-auto data-[orientation=vertical]:px-2 data-[orientation=vertical]:py-0",
  );
  expect(slider.querySelector(".relative.flex")?.className).toBe(
    "relative flex touch-none items-center select-none data-[disabled]:cursor-not-allowed data-[orientation=vertical]:h-full data-[orientation=vertical]:flex-col",
  );
  expect(slider.querySelector(".h-1\\.5")?.className).toBe(
    "relative h-1.5 w-full rounded-full bg-muted data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5",
  );
  expect(slider.querySelector(".absolute.h-full")?.className).toBe(
    "absolute h-full rounded-full bg-primary data-[orientation=vertical]:h-auto data-[orientation=vertical]:w-full",
  );
  const thumb = slider.querySelector(".block");
  expect(thumb?.className).toBe(
    "block size-4 shrink-0 rounded-full border-2 border-primary bg-surface-elevated transition-colors data-[disabled]:cursor-not-allowed data-[disabled]:border-disabled-foreground data-[disabled]:bg-disabled-bg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
  expect(slider.querySelector('input[type="range"]')?.getAttribute("value")).toBe("30");
});
