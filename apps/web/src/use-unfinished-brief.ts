import type { PrivateAccountClient } from "@acme/api-contract";
import { useCallback, useEffect, useRef, useState } from "react";

type BriefClient = PrivateAccountClient["account"]["brief"];
export type RecoveredBrief = Awaited<ReturnType<BriefClient["get"]>>;
type Brief = RecoveredBrief["brief"];

type SaveResult = Awaited<ReturnType<BriefClient["save"]>>;

function useMountedRef() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}

function useAutosaveTimer(
  options: { dirty: boolean; saving: boolean; conflict: unknown; error: unknown; intervalMs: number },
  onSave: () => void,
) {
  const { dirty, saving, conflict, error, intervalMs } = options;
  // Depending on dirty rather than text keeps the timer running during continuous typing.
  useEffect(() => {
    if (!dirty || saving || conflict !== undefined || error !== undefined) return;
    const timer = window.setTimeout(onSave, intervalMs);
    return () => window.clearTimeout(timer);
  }, [dirty, saving, conflict, error, intervalMs, onSave]);
}

function useBriefSave(client: BriefClient, onResult: (result: SaveResult) => void) {
  const mounted = useMountedRef();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();

  const runSave = useCallback(
    async (text: string, expectedVersion: number | null) => {
      setSaving(true);
      setError(undefined);
      try {
        const result = await client.save({ text, expectedVersion });
        if (mounted.current) onResult(result);
      } catch (failure) {
        if (mounted.current) setError(failure);
      } finally {
        if (mounted.current) setSaving(false);
      }
    },
    [client, mounted, onResult],
  );

  return { saving, error, runSave };
}

function useLocalBrief(initial: RecoveredBrief) {
  const [text, setText] = useState(initial.brief?.text ?? "");
  const latestText = useRef(text);
  const [saved, setSaved] = useState<Brief>(initial.brief);
  const [conflict, setConflict] = useState<{ brief: Brief }>();
  const handleResult = useCallback((result: SaveResult) => {
    if (result.status === "conflict") setConflict({ brief: result.brief });
    else {
      setSaved(result.brief);
      setConflict(undefined);
    }
  }, []);
  function edit(next: string) {
    latestText.current = next;
    setText(next);
  }
  function useSaved() {
    if (conflict === undefined) return;
    setSaved(conflict.brief);
    edit(conflict.brief?.text ?? "");
    setConflict(undefined);
  }
  return { text, latestText, saved, conflict, handleResult, edit, useSaved };
}

/** A bounded autosave keeps local edits until an acknowledged write or an explicit conflict decision. */
export function useUnfinishedBrief(initial: RecoveredBrief, client: BriefClient) {
  const local = useLocalBrief(initial);
  const { saving, error, runSave } = useBriefSave(client, local.handleResult);
  const dirty = local.text !== (local.saved?.text ?? "");
  const savedVersion = local.saved?.version ?? null;
  const saveCurrent = useCallback(() => {
    void runSave(local.latestText.current, savedVersion);
  }, [local.latestText, runSave, savedVersion]);

  useAutosaveTimer(
    { dirty, saving, conflict: local.conflict, error, intervalMs: initial.policy.briefSaveIntervalMs },
    saveCurrent,
  );

  return {
    text: local.text,
    edit: local.edit,
    dirty,
    saving,
    error,
    conflict: local.conflict,
    useSaved: local.useSaved,
    retry: saveCurrent,
    keepMine: () => void runSave(local.latestText.current, local.conflict?.brief?.version ?? null),
  };
}
