// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Alert, Empty, Progress, Skeleton, Spinner } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders Alert variants with base classes and matching roles", () => {
  renderWithUiKit(
    <div>
      <Alert title="Info">Info body</Alert>
      <Alert title="Success" variant="success">
        Success body
      </Alert>
      <Alert title="Warning" variant="warning">
        Warning body
      </Alert>
      <Alert title="Danger" variant="destructive">
        Danger body
      </Alert>
    </div>,
  );
  const alerts = document.querySelectorAll('[data-slot="alert"]');
  expect(alerts).toHaveLength(4);
  expect(alerts[0]?.className).toBe(
    "flex gap-3 rounded-md border p-4 text-sm border-info-soft-border bg-info-soft-bg text-info-soft-fg",
  );
  expect(alerts[1]?.className).toBe(
    "flex gap-3 rounded-md border p-4 text-sm border-success-soft-border bg-success-soft-bg text-success-soft-fg",
  );
  expect(alerts[2]?.className).toBe(
    "flex gap-3 rounded-md border p-4 text-sm border-warning-soft-border bg-warning-soft-bg text-warning-soft-fg",
  );
  expect(alerts[3]?.className).toBe(
    "flex gap-3 rounded-md border p-4 text-sm border-destructive-soft-border bg-destructive-soft-bg text-destructive-soft-fg",
  );
  expect(alerts[0]?.getAttribute("role")).toBe("status");
  expect(alerts[1]?.getAttribute("role")).toBe("status");
  expect(alerts[2]?.getAttribute("role")).toBe("status");
  expect(alerts[3]?.getAttribute("role")).toBe("alert");
});

test("renders Alert default info variants for omitted and null variants", () => {
  renderWithUiKit(
    <div>
      <Alert title="Omitted" />
      <Alert title="Null variant" variant={null} />
    </div>,
  );
  const alerts = document.querySelectorAll('[data-slot="alert"]');
  for (const alert of alerts) {
    expect(alert.className).toBe(
      "flex gap-3 rounded-md border p-4 text-sm border-info-soft-border bg-info-soft-bg text-info-soft-fg",
    );
    expect(alert.getAttribute("role")).toBe("status");
  }
  expect(alerts[0]?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(alerts[0]?.querySelector("svg")?.getAttribute("class")).toContain("mt-0.5 size-4 shrink-0");
});

test("renders Alert children only when provided", () => {
  renderWithUiKit(
    <div>
      <Alert title="Bare" />
      <Alert title="With body">Detailed message</Alert>
    </div>,
  );
  const bare = screen.getByText("Bare").parentElement;
  expect(bare?.querySelector(".mt-1")).toBeNull();
  const withBody = screen.getByText("With body").parentElement;
  const body = withBody?.querySelector(".mt-1");
  expect(body?.textContent).toBe("Detailed message");
  expect(screen.getByText("Detailed message").textContent).toBe("Detailed message");
});

test("renders Empty with default minimal layout and full slots", () => {
  renderWithUiKit(
    <div>
      <Empty description="No decks yet." title="Empty title" />
      <Empty
        action={<button type="button">Create</button>}
        description="Start fresh."
        icon={<span data-testid="empty-icon">Icon</span>}
        title="With action"
      />
    </div>,
  );
  const empties = document.querySelectorAll('[data-slot="empty"]');
  expect(empties[0]?.className).toBe(
    "flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface p-8 text-center",
  );
  expect(empties[0]?.querySelector(".mb-3")).toBeNull();
  expect(empties[0]?.querySelector(".mt-4")).toBeNull();
  expect(empties[1]?.querySelector(".mb-3")?.textContent).toBe("Icon");
  expect(empties[1]?.querySelector(".mt-4")?.textContent).toBe("Create");
  expect(screen.getByText("Empty title").className).toBe("text-base font-semibold text-foreground");
  expect(screen.getByText("No decks yet.").className).toBe("mt-1 max-w-sm text-sm text-muted-foreground");
  expect(screen.getByRole("button", { name: "Create" }).textContent).toBe("Create");
});

test("renders Progress with label, percentage and bar classes", () => {
  renderWithUiKit(<Progress label="Export" value={40} />);
  const progress = screen.getByRole("progressbar");
  expect(progress.getAttribute("data-slot")).toBe("progress");
  expect(progress.className).toBe("grid gap-1.5");
  expect(progress.getAttribute("aria-valuenow")).toBe("40");
  expect(screen.getByText("Export").className).toBe("font-medium text-foreground");
  expect(progress.querySelector(".tabular-nums")?.className).toBe("tabular-nums text-muted-foreground");
  expect(progress.querySelector(".h-2")?.className).toBe("h-2 w-full overflow-hidden rounded-full bg-muted");
  expect(progress.querySelector(".h-full")?.className).toBe(
    "h-full bg-primary transition-all data-[indeterminate]:w-1/3 data-[indeterminate]:animate-pulse",
  );
});

test("renders Skeleton and Spinner with default and custom labels", () => {
  renderWithUiKit(
    <div>
      <Skeleton />
      <Spinner />
      <Spinner label="Busy" />
    </div>,
  );
  const skeleton = document.querySelector('[data-slot="skeleton"]');
  expect(skeleton?.className).toBe("animate-pulse rounded-md bg-skeleton");
  expect(skeleton?.getAttribute("aria-hidden")).toBe("true");
  const spinners = document.querySelectorAll('[data-slot="spinner"]');
  expect(spinners[0]?.className).toBe("inline-flex items-center gap-2");
  expect(spinners[0]?.textContent).toBe("Loading");
  expect(spinners[0]?.querySelector("span")?.className).toBe("sr-only");
  expect(spinners[0]?.querySelector("svg")?.getAttribute("class")).toContain("size-4 animate-spin");
  expect(spinners[1]?.textContent).toBe("Busy");
});
