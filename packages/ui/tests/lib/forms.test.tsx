// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { renderWithUiKit } from "../ui-kit.tsx";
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

afterEach(cleanup);

test("renders accessible form controls and accepts keyboard typing", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <div>
      <Field>
        <FieldLabel>Deck title</FieldLabel>
        <Input placeholder="Untitled" />
        <FieldDescription>Public title</FieldDescription>
        <FieldError match={false}>Required</FieldError>
      </Field>
      <Label htmlFor="notes">Notes</Label>
      <Textarea id="notes" />
      <NativeSelect aria-label="Type" defaultValue="slides">
        <option value="slides">Slides</option>
      </NativeSelect>
      <InputGroup>
        <InputGroupAddon>https://</InputGroupAddon>
        <InputGroupInput aria-label="Domain" />
      </InputGroup>
      <InputOtp aria-label="Code" length={4} />
    </div>,
  );
  const title = screen.getByLabelText("Deck title");
  await user.type(title, "Q4 Deck");
  if (!(title instanceof HTMLInputElement)) throw new Error("Expected an input element.");
  expect(title.value).toBe("Q4 Deck");
  expect(screen.getByLabelText("Domain").getAttribute("data-slot")).toBe("input-group-input");
  expect(screen.getAllByRole("textbox").length).toBeGreaterThanOrEqual(4);
});
