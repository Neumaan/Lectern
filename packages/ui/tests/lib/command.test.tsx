// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Command } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("filters and selects Command items via cmdk", async () => {
  const user = userEvent.setup();
  let selected = "";
  renderWithUiKit(
    <Command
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
