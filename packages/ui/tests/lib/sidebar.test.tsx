// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Sidebar, SidebarInput, SidebarInset, SidebarProvider, SidebarRail, SidebarTrigger } from "../../index.ts";
import { renderWithUiKit, stubMobileViewport } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

function renderSidebarShell() {
  renderWithUiKit(
    <SidebarProvider>
      <Sidebar collapsible="icon" label="Workspace">
        <SidebarInput aria-label="Search" placeholder="Search" />
      </Sidebar>
      <SidebarRail />
      <SidebarInset>
        <SidebarTrigger />
      </SidebarInset>
    </SidebarProvider>,
  );
}

test("supports standalone Sidebar outside provider and collapsible SidebarTrigger and rail", async () => {
  const user = userEvent.setup();
  const standalone = renderWithUiKit(<Sidebar label="Standalone">Legacy</Sidebar>);
  expect(screen.getByLabelText("Standalone").getAttribute("data-slot")).toBe("sidebar");
  standalone.unmount();

  renderSidebarShell();
  const sidebar = screen.getByLabelText("Workspace");
  expect(sidebar.getAttribute("data-state")).toBe("expanded");
  const trigger = within(screen.getByRole("main")).getByRole("button", { name: "Toggle Sidebar" });
  expect(trigger.querySelector("svg")?.classList.contains("rtl:-scale-x-100")).toBe(true);
  await user.click(trigger);
  expect(sidebar.getAttribute("data-state")).toBe("collapsed");
  expect(sidebar.getAttribute("data-collapsible")).toBe("icon");

  const rail = document.querySelector('[data-slot="sidebar-rail"]');
  expect(rail?.getAttribute("aria-label")).toBe("Toggle Sidebar");
});

test("toggles Sidebar with Ctrl+B only outside editable inputs", async () => {
  const user = userEvent.setup();
  renderSidebarShell();
  const sidebar = screen.getByLabelText("Workspace");

  await user.keyboard("{Control>}b{/Control}");
  expect(sidebar.getAttribute("data-state")).toBe("collapsed");

  await user.click(screen.getByRole("textbox", { name: "Search" }));
  await user.keyboard("{Control>}b{/Control}");
  expect(sidebar.getAttribute("data-state")).toBe("collapsed");
});

test("opens mobile Sidebar dialog when viewport matches mobile media query", async () => {
  const user = userEvent.setup();
  const restoreViewport = stubMobileViewport();
  try {
    renderWithUiKit(
      <SidebarProvider>
        <Sidebar label="Mobile Nav">Mobile links</Sidebar>
        <SidebarInset>
          <SidebarTrigger />
        </SidebarInset>
      </SidebarProvider>,
    );
    await user.click(within(screen.getByRole("main")).getByRole("button", { name: "Toggle Sidebar" }));
    const dialog = await screen.findByRole("dialog", { name: "Mobile Nav" });
    expect(dialog.getAttribute("data-mobile")).toBe("true");
    expect(dialog.getAttribute("data-slot")).toBe("sidebar");
  } finally {
    restoreViewport();
  }
});
