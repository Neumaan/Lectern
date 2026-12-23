import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import {
  SETTINGS_SCHEMA_VERSION,
  productSettingsSchema,
  publishedSettingsEnvelopeSchema,
  type ProductSettings,
  type PublishedSettingsEnvelope,
} from "@acme/config";

import { createLogger } from "@acme/logger";

type StoreLogger = { error(bindings: { errCode: string }, message: string): void };

function errorCodeOf(error: unknown): string {
  return error instanceof Error ? error.name : "UNKNOWN_ERROR";
}

export class PublicSettingsUnavailableError extends Error {
  readonly code = "SERVICE_UNAVAILABLE" as const;
  readonly reason: "MISSING_COPY" | "INVALID_COPY";

  constructor(reason: "MISSING_COPY" | "INVALID_COPY") {
    super(reason === "MISSING_COPY" ? "Public settings copy is missing." : "Public settings copy is invalid.");
    this.name = "PublicSettingsUnavailableError";
    this.reason = reason;
  }
}

export type DeliveryResult =
  | { readonly status: "delivered"; readonly activeVersion: number; readonly skippedAsStale: boolean }
  | { readonly status: "pending_delivery" };

export type PublicSettingsStore = {
  read(): Promise<PublishedSettingsEnvelope>;
  deliver(envelope: PublishedSettingsEnvelope): Promise<DeliveryResult>;
};

async function atomicWriteJson(filePath: string, value: unknown): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  const handle = await open(tempPath, "w", 0o600);
  try {
    await handle.writeFile(JSON.stringify(value, null, 2), "utf8");
    await handle.sync();
  } catch (error) {
    await handle.close();
    await rm(tempPath, { force: true });
    throw error;
  }
  await handle.close();
  try {
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }
}

function isFileMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function readValidatedPublicCopy(filePath: string): Promise<PublishedSettingsEnvelope> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    throw new PublicSettingsUnavailableError(isFileMissing(error) ? "MISSING_COPY" : "INVALID_COPY");
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    throw new PublicSettingsUnavailableError("INVALID_COPY");
  }
  const envelope = publishedSettingsEnvelopeSchema.safeParse(parsedJson);
  if (!envelope.success) throw new PublicSettingsUnavailableError("INVALID_COPY");
  return envelope.data;
}

export async function initializePublicCopy(
  filePath: string,
  settings: ProductSettings,
  publishedAt: string = new Date().toISOString(),
): Promise<PublishedSettingsEnvelope> {
  const validSettings = productSettingsSchema.parse(settings);
  const envelope = publishedSettingsEnvelopeSchema.parse({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settingsVersion: 0,
    settings: validSettings,
    publishedAt,
  });
  await atomicWriteJson(filePath, envelope);
  return envelope;
}

export function createFilePublicSettingsStore(
  filePath: string,
  writeFile: (path: string, value: unknown) => Promise<void> = atomicWriteJson,
  logger: StoreLogger = createLogger(),
): PublicSettingsStore {
  return {
    read: () => readValidatedPublicCopy(filePath),
    async deliver(envelope) {
      const validated = publishedSettingsEnvelopeSchema.safeParse(envelope);
      if (!validated.success) return { status: "pending_delivery" };
      let currentVersion = -1;
      try {
        currentVersion = (await readValidatedPublicCopy(filePath)).settingsVersion;
      } catch (error) {
        if (!(error instanceof PublicSettingsUnavailableError && error.reason === "MISSING_COPY")) {
          logger.error({ errCode: errorCodeOf(error) }, "Replacing unreadable public settings copy");
        }
      }
      if (currentVersion >= validated.data.settingsVersion) {
        return { status: "delivered", activeVersion: currentVersion, skippedAsStale: true };
      }
      try {
        await writeFile(filePath, validated.data);
        return { status: "delivered", activeVersion: validated.data.settingsVersion, skippedAsStale: false };
      } catch (error) {
        logger.error({ errCode: errorCodeOf(error) }, "Public settings copy delivery failed; leaving pending");
        return { status: "pending_delivery" };
      }
    },
  };
}

export function createMemoryPublicSettingsStore(initial: ProductSettings): PublicSettingsStore {
  let current: PublishedSettingsEnvelope = {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settingsVersion: 0,
    settings: productSettingsSchema.parse(initial),
    publishedAt: "1970-01-01T00:00:00.000Z",
  };
  return {
    read: () => Promise.resolve(current),
    deliver: (envelope) => {
      const validated = publishedSettingsEnvelopeSchema.safeParse(envelope);
      if (!validated.success) return Promise.resolve({ status: "pending_delivery" });
      if (current.settingsVersion >= validated.data.settingsVersion) {
        return Promise.resolve({
          status: "delivered",
          activeVersion: current.settingsVersion,
          skippedAsStale: true,
        });
      }
      current = validated.data;
      return Promise.resolve({
        status: "delivered",
        activeVersion: validated.data.settingsVersion,
        skippedAsStale: false,
      });
    },
  };
}
