// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { Resizable, ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../../index.ts";
import { markedLabels, renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const position = (name = "Resize panels") => screen.getByRole("separator", { name }).getAttribute("aria-valuenow");

const expectPosition = (value: string) => waitFor(() => expect(position()).toBe(value));

test("stacks panels in a vertical group with a grip on the divider", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <ResizablePanelGroup orientation="vertical">
      <ResizablePanel defaultSize="60%">Slide</ResizablePanel>
      <ResizableHandle aria-label="Resize speaker notes" withHandle />
      <ResizablePanel>Speaker notes</ResizablePanel>
    </ResizablePanelGroup>,
  );

  const handle = screen.getByRole("separator", { name: "Resize speaker notes" });
  expect(handle.getAttribute("aria-orientation")).toBe("horizontal");
  expect(handle.querySelector("svg")).not.toBeNull();
  expect(handle.closest('[data-slot="resizable-panel-group"]')?.textContent).toBe("SlideSpeaker notes");
  expect(screen.getByText("Slide").getAttribute("data-slot")).toBe("resizable-panel");
  await waitFor(() => expect(position("Resize speaker notes")).toBe("60"));
  await user.tab();
  expect(document.activeElement).toBe(handle);
  await user.keyboard("{ArrowDown}");
  expect(position("Resize speaker notes")).toBe("61");
});

test("names a composed divider with the published label unless the caller names it", () => {
  renderWithUiKit(
    <ResizablePanelGroup>
      <ResizablePanel>Outline</ResizablePanel>
      <ResizableHandle />
      <ResizablePanel>Deck</ResizablePanel>
      <ResizableHandle aria-label="Resize chat" />
      <ResizablePanel>Chat</ResizablePanel>
    </ResizablePanelGroup>,
    { labels: markedLabels },
  );

  const names = screen.getAllByRole("separator").map((handle) => handle.getAttribute("aria-label"));
  expect(names).toEqual(["resizePanels: Resize panels", "Resize chat"]);
});

test("moves the simple split by keyboard within its limits and resets it on a double-click", async () => {
  const user = userEvent.setup();
  renderWithUiKit(<Resizable defaultSplit={40} end={<span>Editor</span>} start={<span>Outline</span>} />);

  const handle = screen.getByRole("separator", { name: "Resize panels" });
  expect(handle.getAttribute("aria-orientation")).toBe("vertical");
  expect(handle.closest('[data-slot="resizable"]')?.textContent).toBe("OutlineEditor");
  await expectPosition("40");
  await user.tab();
  await user.keyboard("{ArrowRight}");
  expect(position()).toBe("41");
  await user.keyboard("{Shift>}{ArrowLeft}{/Shift}");
  expect(position()).toBe("31");
  await user.keyboard("{Home}");
  expect(position()).toBe("20");
  await user.keyboard("{End}");
  expect(position()).toBe("80");
  fireEvent.doubleClick(handle);
  expect(position()).toBe("40");
});

test("commits once per change, collapses with Enter and restores the size the panel had", async () => {
  const user = userEvent.setup();
  const committed = vi.fn<(layout: number[]) => void>();
  renderWithUiKit(
    <ResizablePanelGroup onLayoutCommit={(layout) => committed(layout)}>
      <ResizablePanel collapsible defaultSize={30} maxSize={45} minSize={25}>
        Chat
      </ResizablePanel>
      <ResizableHandle />
      <ResizablePanel>Deck</ResizablePanel>
    </ResizablePanelGroup>,
  );

  await expectPosition("30");
  await user.tab();
  await user.keyboard("{ArrowRight>3}");
  expect(position()).toBe("33");
  expect(committed).not.toHaveBeenCalled();
  await user.keyboard("{/ArrowRight}");
  expect(committed.mock.calls).toEqual([[[33, 67]]]);

  await user.keyboard("{Enter}");
  expect(position()).toBe("0");
  expect(screen.getByText("Chat").hasAttribute("inert")).toBe(true);
  await user.keyboard("{Enter}");
  expect(position()).toBe("33");
  expect(screen.getByText("Chat").hasAttribute("inert")).toBe(false);
  await user.keyboard("{End}");
  expect(position()).toBe("45");
  expect(committed).toHaveBeenCalledTimes(4);
});

test("restores the simple split and still resets it to its default", async () => {
  const user = userEvent.setup();
  const split = <Resizable autoSaveId="notes" defaultSplit={60} end="Notes" start="Slide" />;
  const firstVisit = renderWithUiKit(split);
  await expectPosition("60");
  await user.tab();
  await user.keyboard("{End}");
  firstVisit.unmount();

  renderWithUiKit(split);
  await expectPosition("80");
  fireEvent.doubleClick(screen.getByRole("separator", { name: "Resize panels" }));
  expect(position()).toBe("60");
});
