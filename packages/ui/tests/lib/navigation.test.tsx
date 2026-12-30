// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Breadcrumb, Pagination, Tabs, TabsContent, TabsList, TabsTrigger } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("switches tabs and updates pagination", async () => {
  const user = userEvent.setup();
  let page = 1;
  renderWithUiKit(
    <div>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Deck" }]} />
      <Tabs defaultValue="one">
        <TabsList>
          <TabsTrigger value="one">One</TabsTrigger>
          <TabsTrigger value="two">Two</TabsTrigger>
        </TabsList>
        <TabsContent value="one">First panel</TabsContent>
        <TabsContent value="two">Second panel</TabsContent>
      </Tabs>
      <Pagination onPageChange={(next) => (page = next)} page={1} totalPages={3} />
    </div>,
  );
  await user.click(screen.getByRole("tab", { name: "Two" }));
  expect(screen.getByRole("tabpanel").textContent).toBe("Second panel");
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(page).toBe(2);
});
