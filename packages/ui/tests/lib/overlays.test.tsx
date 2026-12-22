// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/dom";
import { cleanup, render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Button, Dialog, DialogContent, DialogTitle, DialogTrigger } from "../../index.ts";

afterEach(cleanup);

test("opens Dialog, dismisses on Escape, and restores focus", async () => {
  const user = userEvent.setup();
  render(
    <div>
      <Dialog>
        <DialogTrigger render={<Button>Open dialog</Button>} />
        <DialogContent>
          <DialogTitle>Share settings</DialogTitle>
        </DialogContent>
      </Dialog>
    </div>,
  );
  const trigger = screen.getByRole("button", { name: "Open dialog" });
  await user.click(trigger);
  await waitFor(() => {
    expect(screen.getByRole("dialog", { name: "Share settings" }).textContent).toContain("Share settings");
  });
  await user.keyboard("{Escape}");
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  expect(document.activeElement).toBe(trigger);
});
