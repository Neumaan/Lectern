// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { userEvent, type UserEvent } from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, expect, test } from "vitest";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPortal,
  DrawerTitle,
  DrawerTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";
import { markedLabels, renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();
afterEach(cleanup);

const overlay = () => document.querySelector('[data-slot="drawer-overlay"]');
const resizeButton = () => screen.queryByRole("button", { name: "resizeDrawer: Resize drawer" });

async function openNotes(props: ComponentProps<typeof Drawer> = {}) {
  const user = userEvent.setup();
  renderWithUiKit(
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>Presenter</DialogTitle>
        <Drawer {...props}>
          <DrawerTrigger>Notes</DrawerTrigger>
          <DrawerPortal>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>Speaker notes</DrawerTitle>
                <DrawerDescription>Slide 1 cues.</DrawerDescription>
              </DrawerHeader>
              <DrawerFooter>
                <DrawerClose>Done</DrawerClose>
              </DrawerFooter>
            </DrawerContent>
          </DrawerPortal>
        </Drawer>
      </DialogContent>
    </Dialog>,
    { labels: markedLabels },
  );
  const trigger = await screen.findByRole("button", { name: "Notes" });
  await user.click(trigger);
  return { user, trigger, drawer: await screen.findByRole("dialog", { name: "Speaker notes" }) };
}

test.each(["bottom", "top", "left", "right"] as const)("opens from the %s, its parts named", async (direction) => {
  const { drawer } = await openNotes({ direction, snapPoints: ["content"] });
  expect([drawer.dataset["side"], drawer.dataset["direction"]]).toEqual([direction, direction]);
  const parts = [...drawer.querySelectorAll("[data-slot]")].map((part) => part.getAttribute("data-slot"));
  expect(parts).toEqual(["header", "title", "description", "footer", "close"].map((part) => `drawer-${part}`));
  const bars = drawer.querySelectorAll('[aria-hidden="true"].rounded-full');
  expect(bars).toHaveLength(direction === "bottom" || direction === "top" ? 1 : 0);
  expect(resizeButton()).toBeNull();
});

test.each<[string, (user: UserEvent) => Promise<void>]>([
  ["its button", (user) => user.click(screen.getByRole("button", { name: "Done" }))],
  ["Escape", (user) => user.keyboard("{Escape}")],
  ["an outside press", (user) => user.click(overlay() ?? document.body)],
])("closes only the drawer from %s and returns focus to its trigger", async (_, dismiss) => {
  const { user, trigger } = await openNotes();
  expect(overlay()?.className).toContain("bg-overlay-scrim");
  await dismiss(user);
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Speaker notes" })).toBeNull());
  expect(screen.getByRole("dialog", { name: "Presenter" }).contains(trigger)).toBe(true);
  expect(document.activeElement).toBe(trigger);
});

test("offers a labelled resize button and room for the largest of several heights", async () => {
  const { drawer } = await openNotes({ snapPoints: [0.25, "320px", "90%"] });
  expect(resizeButton()?.getAttribute("aria-controls")).toBe(drawer.id);
  expect(drawer.className).toContain("h-(--drawer-height,auto)");
  expect(drawer.style.getPropertyValue("--drawer-height")).toBe(
    "max(calc(var(--available-height, 100dvh) * 0.25), 320px, calc(var(--available-height, 100dvh) * 0.9))",
  );
});
