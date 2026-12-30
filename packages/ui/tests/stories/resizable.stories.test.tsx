// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Button,
  createResizableController,
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("hides the chat from a button and keeps it hidden on the next visit", async () => {
  const user = userEvent.setup();
  const controller = createResizableController();
  const workspace = (
    <ResizablePanelGroup autoSaveId="workspace" controller={controller} storage={sessionStorage}>
      <ResizablePanel collapsible defaultSize={35} id="chat" minSize={25}>
        Chat
      </ResizablePanel>
      <ResizableHandle />
      <ResizablePanel id="deck">
        <Button onClick={() => controller.expand("chat") || controller.collapse("chat")}>Show or hide chat</Button>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
  const position = () => screen.getByRole("separator").getAttribute("aria-valuenow");
  const firstVisit = renderWithUiKit(workspace);
  await waitFor(() => expect(position()).toBe("35"));
  screen.getByRole("button", { name: "Show or hide chat" }).focus();
  await user.keyboard("{Enter}");
  expect(position()).toBe("0");
  firstVisit.unmount();

  renderWithUiKit(workspace);
  await waitFor(() => expect(position()).toBe("0"));
  expect(localStorage).toHaveLength(0);
  screen.getByRole("button", { name: "Show or hide chat" }).focus();
  await user.keyboard("{Enter}");
  expect(position()).toBe("35");
});
