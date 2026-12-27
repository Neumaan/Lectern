// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Button, Combobox, Field, FieldDescription, FieldError, FieldLabel, Input } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders Controls and Forms catalog primitives through root export", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <div>
      <Field>
        <FieldLabel>Deck title</FieldLabel>
        <Input placeholder="Q4 Review" />
        <FieldDescription>Visible to invited Guests.</FieldDescription>
        <FieldError match={false}>Title is required.</FieldError>
      </Field>
      <Combobox items={["Authorship", "Executive"]} label="Theme" />
      <Button type="submit">Submit</Button>
    </div>,
  );
  const title = screen.getByLabelText("Deck title");
  await user.type(title, "Q4 Deck");
  if (!(title instanceof HTMLInputElement)) throw new Error("Expected input element.");
  expect(title.value).toBe("Q4 Deck");
  const submit = screen.getByRole("button", { name: "Submit" });
  expect(submit.getAttribute("type")).toBe("submit");
  const theme = screen.getByRole("combobox", { name: "Theme" });
  await user.click(theme);
  expect((await screen.findByRole("option", { name: "Authorship" })).textContent).toBe("Authorship");
});
