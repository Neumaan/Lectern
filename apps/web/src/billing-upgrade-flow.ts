import { useId, useRef, useState } from "react";
import {
  planOptionKey,
  submitUpgradeChoice,
  type BillingChangeOption,
  type SubmitUpgradeChoiceInput,
  type UpgradeRefusal,
} from "./billing-change-shared.tsx";

type UpgradeFlowConfig<TPreviewResult, TPreview, TSuccess extends { status: "ok" }> = {
  errorMessage: string;
  onPreview: (choice: { planKey: string; intervalMonths: number }) => Promise<TPreviewResult>;
  onConfirm: SubmitUpgradeChoiceInput<TSuccess>["onConfirm"];
  onRedirect: (url: string) => void;
  onUpgraded: ((result: TSuccess) => void) | undefined;
  classifyPreview: (
    result: TPreviewResult,
  ) => { kind: "refused"; reason: UpgradeRefusal } | { kind: "preview"; preview: TPreview } | { kind: "other" };
  onOtherPreview?: (result: TPreviewResult) => void;
  onClearExtra?: () => void;
};

type UpgradeState<TPreview, TSuccess> = ReturnType<typeof useUpgradeState<TPreview, TSuccess>>;

function useUpgradeState<TPreview, TSuccess>() {
  const [selected, setSelected] = useState<BillingChangeOption | undefined>(undefined);
  const [preview, setPreview] = useState<TPreview | undefined>(undefined);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [refusal, setRefusal] = useState<UpgradeRefusal | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [actionUrl, setActionUrl] = useState<string | undefined>(undefined);
  const [completed, setCompleted] = useState<TSuccess | undefined>(undefined);
  return {
    selected,
    setSelected,
    preview,
    setPreview,
    loadingPreview,
    setLoadingPreview,
    confirming,
    setConfirming,
    refusal,
    setRefusal,
    error,
    setError,
    actionUrl,
    setActionUrl,
    completed,
    setCompleted,
  };
}

async function runPreviewSelection<TPreviewResult, TPreview, TSuccess extends { status: "ok" }>(
  config: UpgradeFlowConfig<TPreviewResult, TPreview, TSuccess>,
  option: BillingChangeOption,
  state: UpgradeState<TPreview, TSuccess>,
) {
  state.setLoadingPreview(true);
  try {
    const result = await config.onPreview({ planKey: option.planKey, intervalMonths: option.intervalMonths });
    const outcome = config.classifyPreview(result);
    if (outcome.kind === "refused") {
      state.setRefusal(outcome.reason);
      state.setSelected(undefined);
    } else if (outcome.kind === "preview") {
      state.setPreview(outcome.preview);
    } else {
      config.onOtherPreview?.(result);
    }
  } catch {
    state.setError(config.errorMessage);
    state.setSelected(undefined);
  } finally {
    state.setLoadingPreview(false);
  }
}

async function runUpgradeConfirm<TPreviewResult, TPreview, TSuccess extends { status: "ok" }>(
  config: UpgradeFlowConfig<TPreviewResult, TPreview, TSuccess>,
  requestKeys: Map<string, string>,
  state: UpgradeState<TPreview, TSuccess>,
) {
  if (state.selected === undefined || state.confirming) return;
  state.setConfirming(true);
  state.setRefusal(undefined);
  state.setError(undefined);
  await submitUpgradeChoice({
    requestKeys,
    option: state.selected,
    onConfirm: config.onConfirm,
    onRedirect: config.onRedirect,
    onActionRequired: state.setActionUrl,
    onRefused: state.setRefusal,
    onCompleted: (result) => {
      state.setCompleted(result);
      state.setSelected(undefined);
      state.setPreview(undefined);
      config.onUpgraded?.(result);
    },
    onError: () => state.setError(config.errorMessage),
  });
  state.setConfirming(false);
}

export function useUpgradeFlow<TPreviewResult, TPreview, TSuccess extends { status: "ok" }>(
  config: UpgradeFlowConfig<TPreviewResult, TPreview, TSuccess>,
) {
  const headingId = useId();
  const requestKeys = useRef(new Map<string, string>());
  const state = useUpgradeState<TPreview, TSuccess>();
  const clearFeedback = () => {
    state.setPreview(undefined);
    config.onClearExtra?.();
    state.setRefusal(undefined);
    state.setError(undefined);
  };
  const selectOption = (option: BillingChangeOption) => {
    state.setSelected(option);
    clearFeedback();
    state.setActionUrl(undefined);
    state.setCompleted(undefined);
    return runPreviewSelection(config, option, state);
  };
  const confirmUpgrade = () => runUpgradeConfirm(config, requestKeys.current, state);
  const cancelSelection = () => {
    if (state.selected !== undefined) requestKeys.current.delete(planOptionKey(state.selected));
    state.setSelected(undefined);
    clearFeedback();
  };
  return { headingId, ...state, selectOption, confirmUpgrade, cancelSelection };
}
