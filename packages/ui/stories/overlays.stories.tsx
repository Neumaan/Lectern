import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ToastProvider, TooltipProvider } from "../index.ts";
import { ConfirmAndDrawer, MenuOverlays, ModalDialogs } from "./overlays-dialogs.tsx";
import { FeedbackBlock, ToastTrigger } from "./overlays-feedback.tsx";

export function OverlaysShowcase() {
  return (
    <TooltipProvider>
      <ToastProvider>
        <div className="flex flex-wrap gap-3">
          <ModalDialogs />
          <ConfirmAndDrawer />
          <MenuOverlays />
          <ToastTrigger />
        </div>
        <FeedbackBlock />
      </ToastProvider>
    </TooltipProvider>
  );
}

async function checkDialogs(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const body = within(document.body);
  const trigger = canvas.getByRole("button", { name: "Open dialog" });
  await userEvent.click(trigger);
  await waitFor(() => expect(body.getByRole("dialog", { name: "Share settings" })).toBeVisible());
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(trigger).toHaveFocus());

  const sheetTrigger = canvas.getByRole("button", { name: "Open sheet" });
  await userEvent.click(sheetTrigger);
  await waitFor(() => expect(body.getByRole("dialog", { name: "Inspector" })).toBeVisible());
  await expect(body.getByText("Inspect slide properties.")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(sheetTrigger).toHaveFocus());

  const revoke = canvas.getByRole("button", { name: "Revoke" });
  await userEvent.click(revoke);
  await waitFor(() => expect(body.getByRole("alertdialog", { name: "Revoke share link?" })).toBeVisible());
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(revoke).toHaveFocus());
}

async function checkMenuAndToast(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const body = within(document.body);
  const menuTrigger = canvas.getByRole("button", { name: "Menu" });
  menuTrigger.focus();
  await userEvent.keyboard("{Enter}");
  const checkbox = await waitFor(() => body.getByRole("menuitemcheckbox", { name: "Show grid" }));
  await expect(checkbox.getAttribute("aria-checked")).toBe("true");
  await userEvent.click(checkbox);
  await waitFor(() => expect(checkbox.getAttribute("aria-checked")).toBe("false"));
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(menuTrigger).toHaveFocus());

  await userEvent.click(canvas.getByRole("button", { name: "Show toast" }));
  const toast = await waitFor(() => body.getByRole("dialog", { name: "Published" }));
  await expect(body.getByText("Revision 1 is live.")).toBeVisible();
  await userEvent.hover(toast);
  const dismiss = await waitFor(() => within(toast).getByRole("button", { name: "Dismiss" }));
  await userEvent.click(dismiss);
  await waitFor(() => expect(body.queryByText("Revision 1 is live.")).toBeNull());
}

const meta = { title: "Catalog/Overlays and Feedback", component: OverlaysShowcase } satisfies Meta<
  typeof OverlaysShowcase
>;
export default meta;
export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    await checkDialogs(canvasElement);
    await checkMenuAndToast(canvasElement);
  },
};
