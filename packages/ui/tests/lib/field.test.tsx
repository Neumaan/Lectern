// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
  Input,
} from "../../index.ts";

afterEach(cleanup);

test("renders styled composable Field primitives with slots and invalid state", () => {
  render(
    <FieldSet>
      <FieldLegend variant="label">Metadata</FieldLegend>
      <FieldGroup>
        <Field invalid orientation="horizontal">
          <FieldContent>
            <FieldLabel>Deck slug</FieldLabel>
            <FieldTitle>URL key</FieldTitle>
            <FieldDescription>Lowercase letters only.</FieldDescription>
          </FieldContent>
          <Input aria-invalid="true" />
          <FieldError match>Slug is required.</FieldError>
        </Field>
        <FieldSeparator>Section</FieldSeparator>
        <FieldSeparator />
      </FieldGroup>
    </FieldSet>,
  );
  expect(screen.getByText("Metadata").getAttribute("data-slot")).toBe("field-legend");
  expect(screen.getByText("Metadata").getAttribute("data-variant")).toBe("label");
  expect(screen.getByText("Deck slug").getAttribute("data-slot")).toBe("field-label");
  expect(screen.getByText("URL key").getAttribute("data-slot")).toBe("field-title");
  expect(screen.getByText("Lowercase letters only.").getAttribute("data-slot")).toBe("field-description");
  expect(screen.getByText("Slug is required.").getAttribute("data-slot")).toBe("field-error");
  expect(screen.getByText("Section").parentElement?.getAttribute("data-slot")).toBe("field-separator");
  expect(screen.getByLabelText("Deck slug").className).toContain("aria-[invalid=true]:border-destructive");
});
