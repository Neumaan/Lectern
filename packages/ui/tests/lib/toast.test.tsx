// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastProvider,
  ToastRoot,
  ToastTitle,
  ToastViewport,
  useToastManager,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

function ToastHarness(props: {
  buttonLabel: string;
  toastTitle: string;
  toastBody: string;
  toastType: string;
  variantOverride?: "default" | "info" | "success" | "warning" | "destructive";
}) {
  const manager = useToastManager();
  return (
    <>
      <button
        onClick={() =>
          manager.add({ title: props.toastTitle, description: props.toastBody, type: props.toastType })
        }
        type="button"
      >
        {props.buttonLabel}
      </button>
      <ToastViewport>
        {manager.toasts.map((entry) => (
          <ToastRoot key={entry.id} toast={entry} variant={props.variantOverride}>
            <ToastAction>Retry</ToastAction>
            <ToastContent>
              <ToastTitle />
              <ToastDescription />
            </ToastContent>
            <ToastClose>Close</ToastClose>
          </ToastRoot>
        ))}
      </ToastViewport>
    </>
  );
}

test("renders styled Toast variants", async () => {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ToastHarness buttonLabel="Notify" toastBody="Try again." toastTitle="Failed" toastType="error" />
    </ToastProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Notify" }));
  const root = await screen.findByRole("dialog", { name: "Failed" });
  expect(root.getAttribute("data-slot")).toBe("toast-root");
  expect(root.getAttribute("data-variant")).toBe("destructive");
  expect(document.querySelector('[data-slot="toast-viewport"]')).not.toBeNull();
});

test("allows explicit ToastRoot variant override and dismisses via ToastClose", async () => {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ToastHarness
        buttonLabel="Push success"
        toastBody="All slides saved."
        toastTitle="Synced"
        toastType="success"
        variantOverride="warning"
      />
    </ToastProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Push success" }));
  const dialog = await screen.findByRole("dialog", { name: "Synced" });
  expect(dialog.getAttribute("data-variant")).toBe("warning");
  expect(dialog.querySelector('[data-slot="toast-description"]')?.textContent).toBe("All slides saved.");
  await user.hover(dialog);
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog", { name: "Synced" })).toBeNull();
});
