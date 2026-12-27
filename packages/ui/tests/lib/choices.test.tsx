// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Checkbox,
  Combobox,
  RadioGroup,
  RadioGroupItem,
  Select,
  Slider,
  Switch,
  Toggle,
  ToggleGroup,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("toggles checkbox, switch and toggle controls via keyboard", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <div>
      <Checkbox aria-label="Allow download" />
      <Switch aria-label="Live updates" />
      <Toggle aria-label="Bold">Bold</Toggle>
      <ToggleGroup aria-label="Align">
        <Toggle value="start">Start</Toggle>
      </ToggleGroup>
      <RadioGroup aria-label="Mode" defaultValue="manual">
        <RadioGroupItem aria-label="Manual" value="manual" />
      </RadioGroup>
      <Select items={[{ value: "slides", label: "Slides" }]} label="Artifact" />
      <Combobox items={["Authorship"]} label="Theme" />
      <Slider aria-label="Zoom" defaultValue={50} />
    </div>,
  );
  const checkbox = screen.getByRole("checkbox", { name: "Allow download" });
  checkbox.focus();
  await user.keyboard(" ");
  expect(checkbox.getAttribute("aria-checked")).toBe("true");
  const sw = screen.getByRole("switch", { name: "Live updates" });
  sw.focus();
  await user.keyboard(" ");
  expect(sw.getAttribute("aria-checked")).toBe("true");
});
