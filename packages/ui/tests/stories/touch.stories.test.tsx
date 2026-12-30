// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Attachment, Button, InputGroup, InputGroupButton, InputGroupInput } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

const touchClasses = (name: string) =>
  [...screen.getByRole("button", { name }).classList].filter((item) => item.startsWith("pointer-coarse:min-"));

test("grows standard buttons on touch and keeps the ones inside other controls compact", () => {
  renderWithUiKit(
    <div>
      <Button>Publish</Button>
      <Button aria-label="Close" size="icon-sm" />
      <Button size="xs">Sort</Button>
      <InputGroup>
        <InputGroupInput aria-label="Share link" />
        <InputGroupButton size="sm">Copy</InputGroupButton>
      </InputGroup>
    </div>,
  );
  const grown = ["pointer-coarse:min-h-11", "pointer-coarse:min-w-11"];
  expect(touchClasses("Publish")).toEqual(grown);
  expect(touchClasses("Close")).toEqual(grown);
  expect(touchClasses("Sort")).toEqual([]);
  expect(touchClasses("Copy")).toEqual(["pointer-coarse:min-h-0", "pointer-coarse:min-w-0"]);
});

test("keeps an attachment's remove button at the 24px minimum for every pointer", () => {
  renderWithUiKit(<Attachment name="Revenue.xlsx" onRemove={() => undefined} />);
  expect([...screen.getByRole("button", { name: "Remove Revenue.xlsx" }).classList]).toContain("size-6");
});
