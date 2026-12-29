// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Dialog, DialogContent, DialogTitle, Select } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);
installJsdomObservers();
// jsdom has no Web Animations, which the sheet uses.
Object.defineProperty(Element.prototype, "animate", { value: () => ({ cancel() {}, pause() {} }) });

test("closes only the list on Escape inside a dialog", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>Export Quarterly review</DialogTitle>
        <Select items={[{ value: "pdf", label: "PDF" }]} label="Export format" presentation="sheet" />
      </DialogContent>
    </Dialog>,
  );
  const trigger = await screen.findByRole("combobox", { name: "Export format" });
  await user.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
  expect(screen.getByRole("dialog", { name: "Export Quarterly review" })).not.toBeNull();
});
