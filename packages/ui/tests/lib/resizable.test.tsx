// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Resizable, ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders vertical ResizablePanelGroup with grip handle", () => {
  renderWithUiKit(
    <ResizablePanelGroup orientation="vertical">
      <ResizablePanel defaultSize="50%">Top pane</ResizablePanel>
      <ResizableHandle aria-label="Split handle" withHandle />
      <ResizablePanel>Bottom pane</ResizablePanel>
    </ResizablePanelGroup>,
  );

  const group = document.querySelector('[data-slot="resizable-panel-group"]');
  expect(group?.getAttribute("data-orientation")).toBe("vertical");
  const panels = group?.querySelectorAll("[data-panel]") ?? [];
  expect(panels).toHaveLength(2);
  expect(panels[0]?.textContent).toBe("Top pane");
  expect(panels[1]?.textContent).toBe("Bottom pane");

  const handle = screen.getByRole("separator", { name: "Split handle" });
  expect(handle.getAttribute("aria-orientation")).toBe("horizontal");
  expect(handle.querySelector("svg")).not.toBeNull();
});

test("renders monolithic Resizable with default horizontal split", () => {
  renderWithUiKit(<Resizable defaultSplit={40} end={<span>Editor</span>} start={<span>Outline</span>} />);

  const group = document.querySelector('[data-slot="resizable"]');
  expect(group?.getAttribute("data-orientation")).toBe("horizontal");
  const panels = group?.querySelectorAll("[data-panel]") ?? [];
  expect(panels).toHaveLength(2);
  expect(panels[0]?.textContent).toBe("Outline");
  expect(panels[1]?.textContent).toBe("Editor");
  expect(screen.getByRole("separator", { name: "Resize panels" }).getAttribute("data-slot")).toBe(
    "resizable-handle",
  );
});
