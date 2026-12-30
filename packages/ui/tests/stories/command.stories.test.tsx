// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import * as Kit from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("composes a headed group, marked text and a page", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <Kit.CommandRoot label="Slide commands">
      <Kit.CommandInput />
      <Kit.CommandList>
        <Kit.CommandPage>
          <Kit.CommandGroup heading="Slide">
            <Kit.CommandEntry>
              <Kit.CommandItemText>Duplicate</Kit.CommandItemText>
            </Kit.CommandEntry>
          </Kit.CommandGroup>
          <Kit.CommandEntry page="theme">Theme</Kit.CommandEntry>
        </Kit.CommandPage>
        <Kit.CommandPage value="theme">
          <Kit.CommandEntry>Dark</Kit.CommandEntry>
        </Kit.CommandPage>
      </Kit.CommandList>
    </Kit.CommandRoot>,
  );
  await user.type(screen.getByRole("combobox", { name: "Search commands..." }), "dup");
  expect(screen.getByRole("group", { name: "Slide" }).querySelector("mark")?.textContent).toBe("Dup");
  await user.clear(screen.getByRole("combobox"));
  await user.click(screen.getByRole("option", { name: "Theme" }));
  expect(screen.getAllByRole("option")).toEqual([screen.getByRole("option", { name: "Dark" })]);
});
