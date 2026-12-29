// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputOtp,
  Label,
  NativeSelect,
  Textarea,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders Label, Input and Textarea with exact classes and Input type default", () => {
  renderWithUiKit(
    <div>
      <Label htmlFor="notes">Notes</Label>
      <Input placeholder="Untitled" />
      <Input aria-label="Email" type="email" />
      <Textarea id="notes" />
    </div>,
  );
  const label = screen.getByText("Notes");
  expect(label.getAttribute("data-slot")).toBe("label");
  expect(label.getAttribute("for")).toBe("notes");
  expect(label.className).toBe("text-sm font-medium leading-tight text-foreground select-none");
  const input = screen.getByPlaceholderText("Untitled");
  expect(input.getAttribute("data-slot")).toBe("input");
  expect(input.getAttribute("type")).toBe("text");
  expect(input.className).toBe(
    "h-9 w-full rounded-md px-3 text-sm placeholder:text-muted-foreground file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive border border-input bg-input-bg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
  expect(screen.getByLabelText("Email").getAttribute("type")).toBe("email");
  const textarea = screen.getByRole("textbox", { name: "Notes" });
  expect(textarea.getAttribute("data-slot")).toBe("textarea");
  expect(textarea.className).toBe(
    "min-h-20 w-full rounded-md px-3 py-2 text-sm placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive border border-input bg-input-bg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
});

test("renders NativeSelect with wrapper, select and chevron classes", () => {
  renderWithUiKit(
    <NativeSelect aria-label="Type" defaultValue="slides">
      <option value="slides">Slides</option>
    </NativeSelect>,
  );
  const select = screen.getByRole("combobox", { name: "Type" });
  expect(select.tagName).toBe("SELECT");
  expect(select.getAttribute("data-slot")).toBe("native-select");
  const wrapper = select.parentElement;
  expect(wrapper?.getAttribute("data-slot")).toBe("native-select-wrapper");
  expect(wrapper?.className).toBe("relative inline-flex w-full items-center");
  expect(select.className).toBe(
    "h-9 w-full appearance-none rounded-md ps-3 pe-8 text-sm disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground border border-input bg-input-bg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
  expect(select.textContent).toBe("Slides");
  expect(wrapper?.querySelector("svg")?.getAttribute("class")).toContain(
    "pointer-events-none absolute end-2.5 size-4 text-muted-foreground",
  );
});

test("renders InputGroup parts with exact classes and slots", () => {
  renderWithUiKit(
    <InputGroup>
      <InputGroupAddon>https://</InputGroupAddon>
      <InputGroupInput aria-label="Domain" />
    </InputGroup>,
  );
  const group = screen.getByRole("group");
  expect(group.getAttribute("data-slot")).toBe("input-group");
  expect(group.className).toBe(
    "group/input-group relative m-0 flex h-9 w-full min-w-0 items-center rounded-md border border-input bg-input-bg p-0 transition-colors has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:items-stretch has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:items-stretch has-[>textarea]:h-auto has-[[data-slot][aria-invalid=true]]:border-destructive has-[[data-slot][aria-invalid=true]]:outline-destructive focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring",
  );
  const addon = screen.getByText("https://");
  expect(addon.getAttribute("data-slot")).toBe("input-group-addon");
  expect(addon.getAttribute("data-align")).toBe("inline-start");
  expect(addon.className).toBe(
    "flex items-center gap-2 text-sm font-medium text-muted-foreground select-none [&_svg:not([class*='size-'])]:size-4 order-first ps-3",
  );
  const input = screen.getByLabelText("Domain");
  expect(input.getAttribute("data-slot")).toBe("input-group-input");
  expect(input.className).toBe(
    "h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground",
  );
});

test("renders InputOtp roots, per-digit aria labels and input classes", () => {
  renderWithUiKit(<InputOtp aria-label="Code" length={3} />);
  const root = screen.getByRole("group", { name: "Code" });
  expect(root.getAttribute("data-slot")).toBe("input-otp");
  expect(root.className).toBe("flex items-center gap-2");
  const inputs = Array.from(
    root.querySelectorAll<HTMLInputElement>('input[type="text"]:not([aria-hidden="true"])'),
  );
  expect(inputs).toHaveLength(3);
  expect(screen.getByLabelText("Code", { selector: "input" })).toBe(inputs[0]);
  expect(inputs[0]?.getAttribute("aria-label")).toBeNull();
  expect(inputs[1]?.getAttribute("aria-label")).toBe("Code, digit 2");
  expect(inputs[2]?.getAttribute("aria-label")).toBe("Code, digit 3");
  for (const input of inputs) {
    expect(input.className).toBe(
      "size-10 rounded-md text-center font-mono text-base tabular-nums focus-visible:z-10 disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive border border-input bg-input-bg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
    );
  }
});

test("renders Field label, description and error state through Base UI", () => {
  renderWithUiKit(
    <Field invalid>
      <FieldLabel>Deck title</FieldLabel>
      <Input />
      <FieldDescription>Shown publicly</FieldDescription>
      <FieldError match>Required field</FieldError>
    </Field>,
  );
  expect(screen.getByText("Shown publicly").textContent).toBe("Shown publicly");
  expect(screen.getByText("Required field").textContent).toBe("Required field");
  expect(screen.getByLabelText("Deck title").tagName).toBe("INPUT");
});
