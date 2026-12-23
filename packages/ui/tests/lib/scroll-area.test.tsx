// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ScrollArea, ScrollBar } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders ScrollArea viewport, corner and horizontal ScrollBar thumb", () => {
  render(
    <ScrollArea>
      <div>Scrollable body</div>
      <ScrollBar keepMounted orientation="horizontal" />
    </ScrollArea>,
  );

  expect(screen.getByText("Scrollable body").parentElement?.getAttribute("data-slot")).toBe(
    "scroll-area-viewport",
  );
  const scrollbar = document.querySelector('[data-slot="scroll-area-scrollbar"][data-orientation="horizontal"]');
  expect(scrollbar?.getAttribute("data-orientation")).toBe("horizontal");
  expect(scrollbar?.querySelector('[data-slot="scroll-area-thumb"]')).not.toBeNull();
});
