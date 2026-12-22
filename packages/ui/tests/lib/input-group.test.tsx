// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupText, InputGroupTextarea } from "../../index.ts";

afterEach(cleanup);

test("renders InputGroup align variants, text, button and textarea slots", () => {
  render(
    <InputGroup>
      <InputGroupAddon align="block-start">
        <InputGroupText>Header</InputGroupText>
      </InputGroupAddon>
      <InputGroupTextarea aria-label="Prompt" />
      <InputGroupAddon align="block-end">
        <InputGroupButton size="sm" variant="outline">
          Apply
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>,
  );
  expect(screen.getByText("Header").getAttribute("data-slot")).toBe("input-group-text");
  expect(screen.getByText("Header").parentElement?.getAttribute("data-align")).toBe("block-start");
  expect(screen.getByLabelText("Prompt").getAttribute("data-slot")).toBe("input-group-textarea");
  const apply = screen.getByRole("button", { name: "Apply" });
  expect(apply.getAttribute("data-slot")).toBe("input-group-button");
  expect(apply.getAttribute("data-size")).toBe("sm");
  expect(apply.parentElement?.getAttribute("data-align")).toBe("block-end");
});
