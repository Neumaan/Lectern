// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { UpgradeRefusal } from "./billing-change-shared.tsx";
import { plusMonthlyOption } from "./billing-change-test-helpers.tsx";
import { useUpgradeFlow } from "./billing-upgrade-flow.ts";

type PreviewResult =
  | { status: "ok"; amount: number }
  | { status: "other"; note: string }
  | { status: "refused"; reason: UpgradeRefusal };

type ConfirmResult =
  | { status: "ok"; credits: number }
  | { status: "action_required"; url: string }
  | { status: "refused"; reason: UpgradeRefusal };

function classifyPreview(result: PreviewResult) {
  if (result.status === "refused") return { kind: "refused" as const, reason: result.reason };
  if (result.status === "other") return { kind: "other" as const };
  return { kind: "preview" as const, preview: { amount: result.amount } };
}

function setupFlow(overrides: {
  onPreview?: (choice: { planKey: string; intervalMonths: number }) => Promise<PreviewResult>;
  onConfirm?: (choice: { requestKey: string; planKey: string; intervalMonths: number }) => Promise<ConfirmResult>;
  onRedirect?: (url: string) => void;
  onUpgraded?: (result: { status: "ok"; credits: number }) => void;
  onOtherPreview?: (result: PreviewResult) => void;
  onClearExtra?: () => void;
}) {
  return renderHook(() =>
    useUpgradeFlow<PreviewResult, { amount: number }, { status: "ok"; credits: number }>({
      errorMessage: "Upgrade failed",
      onPreview: overrides.onPreview ?? (() => Promise.resolve({ status: "ok", amount: 2900 })),
      onConfirm: overrides.onConfirm ?? (() => Promise.resolve({ status: "ok", credits: 950 })),
      onRedirect: overrides.onRedirect ?? vi.fn(),
      onUpgraded: overrides.onUpgraded,
      ...(overrides.onOtherPreview === undefined ? {} : { onOtherPreview: overrides.onOtherPreview }),
      ...(overrides.onClearExtra === undefined ? {} : { onClearExtra: overrides.onClearExtra }),
      classifyPreview,
    }),
  );
}

test("selectOption loads preview and confirmUpgrade completes with cleared selection", async () => {
  const onUpgraded = vi.fn();
  const onConfirm = vi.fn(() => Promise.resolve<ConfirmResult>({ status: "ok", credits: 950 }));
  const { result } = setupFlow({ onConfirm, onUpgraded });

  await act(() => result.current.confirmUpgrade());
  expect(onConfirm).not.toHaveBeenCalled();

  await act(() => result.current.selectOption(plusMonthlyOption));
  expect(result.current.selected).toEqual(plusMonthlyOption);
  expect(result.current.preview).toEqual({ amount: 2900 });

  await act(() => result.current.confirmUpgrade());
  expect(onUpgraded).toHaveBeenCalledWith({ status: "ok", credits: 950 });
  expect(result.current.completed).toEqual({ status: "ok", credits: 950 });
  expect(result.current.selected).toBeUndefined();
  expect(result.current.preview).toBeUndefined();
});

test("selectOption handles refused, other, and thrown preview results", async () => {
  const onOtherPreview = vi.fn();
  const onClearExtra = vi.fn();
  const onPreview = vi
    .fn<(choice: { planKey: string; intervalMonths: number }) => Promise<PreviewResult>>()
    .mockResolvedValueOnce({ status: "refused", reason: "not_upgrade" })
    .mockResolvedValueOnce({ status: "other", note: "below_minimum" })
    .mockRejectedValueOnce(new Error("offline"));
  const { result } = setupFlow({ onPreview, onOtherPreview, onClearExtra });

  await act(() => result.current.selectOption(plusMonthlyOption));
  expect(result.current.refusal).toBe("not_upgrade");
  expect(result.current.selected).toBeUndefined();

  await act(() => result.current.selectOption(plusMonthlyOption));
  expect(onClearExtra).toHaveBeenCalledTimes(2);
  expect(onOtherPreview).toHaveBeenCalledWith({ status: "other", note: "below_minimum" });

  await act(() => result.current.selectOption(plusMonthlyOption));
  expect(result.current.error).toBe("Upgrade failed");
  expect(result.current.selected).toBeUndefined();
});

test("confirmUpgrade handles action_required, error retry key reuse, and refusal", async () => {
  const seenKeys: string[] = [];
  const onRedirect = vi.fn();
  const actionUrl = "https://checkout.dodopayments.com/confirm/flow_1";
  const onConfirm = vi
    .fn<(choice: { requestKey: string; planKey: string; intervalMonths: number }) => Promise<ConfirmResult>>()
    .mockImplementationOnce((choice) => {
      seenKeys.push(choice.requestKey);
      return Promise.resolve({ status: "action_required", url: actionUrl });
    })
    .mockImplementationOnce((choice) => {
      seenKeys.push(choice.requestKey);
      return Promise.reject(new Error("timeout"));
    })
    .mockImplementationOnce((choice) => {
      seenKeys.push(choice.requestKey);
      return Promise.resolve({ status: "refused", reason: "payment_failed" });
    });
  const { result } = setupFlow({ onConfirm, onRedirect });

  await act(() => result.current.selectOption(plusMonthlyOption));
  await act(() => result.current.confirmUpgrade());
  expect(result.current.actionUrl).toBe(actionUrl);
  expect(onRedirect).toHaveBeenCalledWith(actionUrl);

  await act(() => result.current.confirmUpgrade());
  expect(result.current.error).toBe("Upgrade failed");

  await act(() => result.current.confirmUpgrade());
  expect(result.current.refusal).toBe("payment_failed");
  expect(seenKeys[1]).toBe(seenKeys[0]);
  expect(seenKeys[2]).toBe(seenKeys[0]);
});

test("cancelSelection clears state and forgets the stored request key", async () => {
  const seenKeys: string[] = [];
  const onConfirm = vi.fn((choice: { requestKey: string; planKey: string; intervalMonths: number }) => {
    seenKeys.push(choice.requestKey);
    return Promise.reject(new Error("retryable"));
  });
  const { result } = setupFlow({ onConfirm });

  await act(() => result.current.selectOption(plusMonthlyOption));
  await act(() => result.current.confirmUpgrade());
  act(() => result.current.cancelSelection());
  expect(result.current.selected).toBeUndefined();
  expect(result.current.preview).toBeUndefined();
  expect(result.current.error).toBeUndefined();

  await act(() => result.current.selectOption(plusMonthlyOption));
  await act(() => result.current.confirmUpgrade());
  expect(seenKeys).toHaveLength(2);
  expect(seenKeys[1]).not.toBe(seenKeys[0]);
});
