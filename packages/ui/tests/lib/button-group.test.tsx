// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Button, ButtonGroup, ButtonGroupSeparator, ButtonGroupText, buttonGroupVariants } from "../../index.ts";

afterEach(cleanup);

test("renders ButtonGroup with horizontal and vertical orientations, text and separator", () => {
  render(
    <ButtonGroup aria-label="Actions" orientation="vertical">
      <ButtonGroupText>Mode</ButtonGroupText>
      <ButtonGroupSeparator orientation="horizontal" />
      <Button variant="outline">Edit</Button>
    </ButtonGroup>,
  );
  const group = screen.getByRole("group", { name: "Actions" });
  expect(group.tagName).toBe("DIV");
  expect(group.getAttribute("role")).toBe("group");
  expect(group.getAttribute("data-orientation")).toBe("vertical");
  expect(group.getAttribute("data-slot")).toBe("button-group");
  expect(buttonGroupVariants({ orientation: "horizontal" })).toContain("rounded-s-none");
});
