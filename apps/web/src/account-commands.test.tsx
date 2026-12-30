// @vitest-environment jsdom
import { defaultLocalization, defaultPublicContent } from "@acme/config";
import { UiKitProvider } from "@acme/ui";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { installJsdomObservers } from "../../../tests/fakes/jsdom-observers.ts";
import AccountCommands from "./account-commands.tsx";

installJsdomObservers();

test("names the palette, narrows its pages to the search, then clears it and closes on Escape", async () => {
  const changes: boolean[] = [];
  const links = [
    { href: "/app/settings/profile", label: "Profile" },
    { href: "/app/billing", label: "Billing" },
  ];
  render(
    <UiKitProvider labels={defaultPublicContent.uiLabels} localization={defaultLocalization}>
      <AccountCommands label="Find a page" links={links} onOpenChange={(open) => changes.push(open)} />
    </UiKitProvider>,
  );
  await screen.findByRole("dialog", { name: "Find a page" });
  const names = () => screen.getAllByRole("option").map((option) => option.textContent);
  expect(names()).toEqual(["Profile", "Billing"]);
  const search = screen.getByRole("combobox");
  fireEvent.change(search, { target: { value: "bill" } });
  expect(names()).toEqual(["Billing"]);
  fireEvent.keyDown(search, { key: "Escape" });
  expect(names()).toEqual(["Profile", "Billing"]);
  expect(changes).toEqual([]);
  fireEvent.keyDown(search, { key: "Escape" });
  expect(changes).toEqual([false]);
});
