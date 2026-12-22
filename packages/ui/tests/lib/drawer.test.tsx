// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Drawer right direction without drag handle", () => {
  render(
    <Drawer direction="right" open>
      <DrawerTrigger>Notes</DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Speaker notes</DrawerTitle>
          <DrawerDescription>Slide 1 cues.</DrawerDescription>
        </DrawerHeader>
        <DrawerFooter>Close</DrawerFooter>
      </DrawerContent>
    </Drawer>,
  );
  const drawer = document.querySelector('[data-slot="drawer-content"]');
  expect(drawer?.getAttribute("data-direction")).toBe("right");
  expect(drawer?.className).toContain("rounded-l-lg");
  expect(drawer?.querySelector(".rounded-full.bg-muted")).toBeNull();
});

test("renders bottom Drawer drag handle and dismisses via DrawerClose", async () => {
  const user = userEvent.setup();
  render(
    <Drawer defaultOpen direction="bottom">
      <DrawerContent>
        <DrawerTitle>Outline drawer</DrawerTitle>
        <DrawerClose>Shut drawer</DrawerClose>
      </DrawerContent>
    </Drawer>,
  );
  const sheet = document.querySelector('[data-slot="drawer-content"]');
  expect(sheet?.getAttribute("data-direction")).toBe("bottom");
  expect(sheet?.querySelector(".rounded-full.bg-muted")?.getAttribute("aria-hidden")).toBe("true");
  const shut = screen.getByRole("button", { name: "Shut drawer" });
  expect(shut.getAttribute("data-slot")).toBe("drawer-close");
  await user.click(shut);
  expect(screen.queryByRole("dialog")).toBeNull();
});
