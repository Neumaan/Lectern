// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Checkbox,
  FieldSeparator,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
  InputOtp,
  Label,
  NativeSelect,
  RadioGroup,
  RadioGroupItem,
  Select,
  Slider,
  Switch,
  Textarea,
  Toggle,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders addon inputs, textarea notes, separator, and OTP digits via root export", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <section>
      <FieldSeparator>Channels</FieldSeparator>
      <InputGroup>
        <InputGroupAddon>https://</InputGroupAddon>
        <InputGroupInput aria-label="Host name" placeholder="deck.example" />
        <InputGroupAddon align="inline-end">
          <InputGroupButton size="icon-xs">Copy</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <InputGroup>
        <InputGroupTextarea aria-label="Speaker cue" />
        <InputGroupAddon align="block-end">
          <InputGroupText>Plain text</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <Textarea aria-label="Abstract" />
      <InputOtp aria-label="Passcode" length={4} />
    </section>,
  );
  const host = screen.getByRole("textbox", { name: "Host name" });
  await user.type(host, "slides.local");
  if (!(host instanceof HTMLInputElement)) throw new Error("Expected host input element.");
  expect(host.value).toBe("slides.local");
  expect(screen.getByText("Channels").parentElement?.getAttribute("data-slot")).toBe("field-separator");
  expect(screen.getByText("Plain text").getAttribute("data-slot")).toBe("input-group-text");
  expect(screen.getByRole("button", { name: "Copy" }).getAttribute("data-size")).toBe("icon-xs");
  expect(screen.getByRole("textbox", { name: "Abstract" }).tagName).toBe("TEXTAREA");
  const digitOne = screen.getByLabelText("Passcode", { selector: "input" });
  const digitTwo = screen.getByLabelText("Passcode, digit 2");
  await user.type(digitOne, "73");
  if (!(digitOne instanceof HTMLInputElement) || !(digitTwo instanceof HTMLInputElement)) {
    throw new Error("Expected OTP digit inputs.");
  }
  expect(digitOne.value).toBe("7");
  expect(digitTwo.value).toBe("3");
});

test("renders native select, toggles, and radio group via root export", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <section>
      <NativeSelect aria-label="Format kind" defaultValue="deck">
        <option value="deck">Deck</option>
        <option value="brief">Brief</option>
      </NativeSelect>
      <Checkbox aria-label="Export PDF" />
      <Switch aria-label="Auto sync" />
      <Toggle aria-label="Underline">Underline</Toggle>
      <RadioGroup aria-label="Release mode" defaultValue="staged">
        <RadioGroupItem id="rel-staged" value="staged" />
        <Label htmlFor="rel-staged">Staged</Label>
        <RadioGroupItem id="rel-instant" value="instant" />
        <Label htmlFor="rel-instant">Instant</Label>
      </RadioGroup>
    </section>,
  );
  const native = screen.getByRole("combobox", { name: "Format kind" });
  await user.selectOptions(native, "brief");
  if (!(native instanceof HTMLSelectElement)) throw new Error("Expected select element.");
  expect(native.value).toBe("brief");
  const checkbox = screen.getByRole("checkbox", { name: "Export PDF" });
  const toggleSwitch = screen.getByRole("switch", { name: "Auto sync" });
  const underline = screen.getByRole("button", { name: "Underline" });
  await user.click(checkbox);
  await user.click(toggleSwitch);
  await user.click(underline);
  expect(checkbox.getAttribute("aria-checked")).toBe("true");
  expect(toggleSwitch.getAttribute("aria-checked")).toBe("true");
  expect(underline.getAttribute("aria-pressed")).toBe("true");
  const instant = screen.getByRole("radio", { name: "Instant" });
  await user.click(instant);
  expect(instant.getAttribute("aria-checked")).toBe("true");
});

test("renders simple select and single-thumb slider via root export", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <section>
      <Select items={[{ value: "deck", label: "Deck" }]} label="Artifact format" />
      <Slider aria-label="Scale" defaultValue={65} />
    </section>,
  );
  const scale = screen.getByRole("slider", { name: "Scale" });
  expect(scale.getAttribute("aria-valuenow")).toBe("65");
  const format = screen.getByRole("combobox", { name: "Artifact format" });
  await user.click(format);
  expect((await screen.findByRole("option", { name: "Deck", hidden: true })).textContent).toBe("Deck");
});
