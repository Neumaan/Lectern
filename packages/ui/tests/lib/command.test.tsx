// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { act, cleanup, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import * as Kit from "../../index.ts";
import { markedLabels, renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("filters and selects Command items", async () => {
  const user = userEvent.setup();
  let selected = "";
  renderWithUiKit(
    <Kit.Command
      items={[
        { id: "new", label: "New Slides deck", onSelect: () => (selected = "new") },
        { id: "export", label: "Export PPTX", onSelect: () => (selected = "export") },
      ]}
      label="Commands"
    />,
  );
  await user.type(screen.getByRole("combobox"), "export");
  expect(screen.queryByRole("option", { name: "New Slides deck" })).toBeNull();
  await user.click(screen.getByRole("option", { name: "Export PPTX" }));
  expect(selected).toBe("export");
});

const search = () => screen.getByRole<HTMLInputElement>("combobox");

async function openPalette(props: { closeOnSelect?: boolean } = {}) {
  const user = userEvent.setup();
  const ran = vi.fn<(id: string) => void>();
  const upload = Promise.withResolvers<undefined>();
  const publish = vi.fn(() => upload.promise);
  const pdf = { id: "pdf", label: "PDF", shortcut: "mod+p", onSelect: () => ran("pdf") };
  const items: Kit.CommandItem[] = [
    { id: "new", label: "New deck", keywords: ["create"], onSelect: () => ran("new") },
    { id: "export", label: "Export", items: [pdf] },
    { id: "publish", label: "Publish", onSelect: publish },
  ];
  const palette = { items, label: "Deck commands", trigger: <button type="button">Open</button>, ...props };
  renderWithUiKit(<Kit.CommandDialog {...palette} />, { labels: markedLabels });
  const trigger = screen.getByRole("button", { name: "Open" });
  await user.click(trigger);
  await waitFor(() => expect(document.activeElement).toBe(search()));
  return { user, ran, publish, upload, trigger };
}

const expectClosed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const expectOption = (name: string) =>
  expect(screen.getAllByRole("option")).toEqual([screen.getByRole("option", { name })]);

test("marks matching letters, finds related words and says when nothing matches", async () => {
  const { user } = await openPalette();
  await user.keyboard("exp");
  expect(document.querySelector("mark")?.textContent).toBe("Exp");
  expect(screen.queryByText("noCommands: No commands found.")).toBeNull();
  await user.clear(search());
  await user.keyboard("create");
  expectOption("New deck");
  await user.keyboard("zzz");
  expect(screen.getByText("noCommands: No commands found.").closest('[role="listbox"]')).toBeNull();
});

test("goes back a page with Backspace or Escape, which closes the palette last", async () => {
  const { user, trigger } = await openPalette();
  await user.keyboard("exp{Enter}");
  expectOption("PDF");
  await user.keyboard("{Backspace}");
  expect(search().value).toBe("exp");
  await user.keyboard("{Enter}pd{Escape}");
  expect(search().value).toBe("");
  expectOption("PDF");
  await user.keyboard("{Escape}");
  expect(search().value).toBe("exp");
  await user.keyboard("{Escape}");
  expect(screen.getAllByRole("option")).toHaveLength(3);
  await user.keyboard("{Escape}");
  await expectClosed();
  expect(document.activeElement).toBe(trigger);
});

test("names the open page and offers a way back without a keyboard", async () => {
  const { user } = await openPalette();
  expect(screen.queryByRole("button", { name: "back: Back" })).toBeNull();
  await user.keyboard("exp{Enter}");
  expect(screen.getByText("Export").closest('[role="listbox"]')).toBeNull();
  await user.click(screen.getByRole("button", { name: "back: Back" }));
  expectOption("Export");
  expect(search().value).toBe("exp");
  expect(document.activeElement).toBe(search());
  expect(screen.queryByRole("button", { name: "back: Back" })).toBeNull();
});

test("closes when a command is chosen, by press or shortcut, and returns focus to the trigger", async () => {
  const { user, ran, trigger } = await openPalette();
  await user.click(screen.getByRole("option", { name: "Export" }));
  await user.click(screen.getByRole("option", { name: "PDF" }));
  await expectClosed();
  expect(document.activeElement).toBe(trigger);
  await user.click(trigger);
  await user.keyboard("{Control>}p{/Control}");
  await expectClosed();
  expect(ran.mock.calls).toEqual([["pdf"], ["pdf"]]);
});

test("stays open after a command when the caller asks", async () => {
  const { user, ran } = await openPalette({ closeOnSelect: false });
  await user.keyboard("{Enter}{Enter}");
  expect(ran.mock.calls).toEqual([["new"], ["new"]]);
});

test("shows a slow command as busy, ignores repeat presses and closes when it finishes", async () => {
  const { user, publish, upload } = await openPalette();
  await user.keyboard("pub{Enter}{Enter}");
  const option = screen.getByRole("option", { name: "Publish" });
  expect(option.getAttribute("aria-busy")).toBe("true");
  expect(option.querySelector("svg")).not.toBeNull();
  expect(publish).toHaveBeenCalledTimes(1);
  upload.resolve(undefined);
  await expectClosed();
});

test("stays open when a slow command fails, or finishes after the palette was reopened", async () => {
  const failed = await openPalette();
  await failed.user.keyboard("pub{Enter}");
  failed.upload.reject(new Error("Offline"));
  const option = screen.getByRole("option", { name: "Publish" });
  await waitFor(() => expect(option.hasAttribute("aria-busy")).toBe(false));
  cleanup();
  const { user, upload, trigger } = await openPalette();
  await user.keyboard("{ArrowUp}{Enter}{Escape}");
  await expectClosed();
  await user.click(trigger);
  upload.resolve(undefined);
  await act(() => upload.promise);
  expect(screen.getByRole("dialog", { name: "Deck commands" })).not.toBeNull();
});
