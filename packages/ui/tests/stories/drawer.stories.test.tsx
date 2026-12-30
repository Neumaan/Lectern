// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { expect, test } from "vitest";
import { Drawer, DrawerContent, DrawerTitle } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();

test("edits the slide behind an open drawer that is not modal, without dimming it", async () => {
  renderWithUiKit(
    <>
      <input aria-label="Headline" />
      <Drawer defaultOpen modal={false}>
        <DrawerContent>
          <DrawerTitle>Slide settings</DrawerTitle>
        </DrawerContent>
      </Drawer>
    </>,
  );
  await screen.findByRole("dialog", { name: "Slide settings" });
  expect(document.querySelector('[data-slot="drawer-overlay"]')).toBeNull();
  await userEvent.type(screen.getByRole("textbox", { name: "Headline" }), "Q4 review");
  expect(screen.getByDisplayValue("Q4 review")).toBe(document.activeElement);
});
