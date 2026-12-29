import { defaultProductSettings } from "@acme/config";
import type { ConfigHistory } from "../staff-console-client.ts";

export const historyPath = "/internal/config/history";
export const reviewPath = "/internal/config/review";
export const publishPath = "/internal/config/publish";
export const rollbackPath = "/internal/config/rollback";
export const repairPath = "/internal/config/repair-delivery";
export const readinessPath = "/readyz";

export function makeKeySequence(...keys: string[]) {
  let index = 0;
  return () => {
    const key = keys[index] ?? `key-fallback-${index}`;
    index += 1;
    return key;
  };
}

export function twoVersionHistory(activeVersion = 2): ConfigHistory {
  return {
    activeVersion,
    versions: [
      {
        version: 2,
        schemaVersion: 1,
        settings: { ...defaultProductSettings, appName: "Lectern Studio" },
        actorId: "0199f0c0-0000-7000-8000-000000000010",
        sourceVersion: null,
        reason: "Rename product",
        publishedAt: "2026-12-28T10:05:00.000Z",
      },
      {
        version: 1,
        schemaVersion: 1,
        settings: defaultProductSettings,
        actorId: "0199f0c0-0000-7000-8000-000000000010",
        sourceVersion: null,
        reason: "Initial publish",
        publishedAt: "2026-12-28T10:00:00.000Z",
      },
    ],
    audit: [],
  };
}

export function commandOutcome(overrides: {
  status?: "delivered" | "pending_delivery";
  activeVersion?: number;
  previousVersion?: number | null;
  resultingVersion: number;
  sourceVersion?: number | null;
  replayed?: boolean;
}) {
  return {
    status: overrides.status ?? "delivered",
    activeVersion: overrides.activeVersion ?? overrides.resultingVersion,
    previousVersion: overrides.previousVersion === undefined ? 2 : overrides.previousVersion,
    resultingVersion: overrides.resultingVersion,
    sourceVersion: overrides.sourceVersion ?? null,
    replayed: overrides.replayed ?? false,
    skippedAsStale: false,
    envelope: {
      schemaVersion: 1,
      settingsVersion: overrides.resultingVersion,
      settings: { ...defaultProductSettings, appName: "Lectern Next" },
      publishedAt: "2026-12-28T11:00:00.000Z",
    },
  };
}
