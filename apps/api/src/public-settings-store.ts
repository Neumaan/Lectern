import type { R2ObjectStoreOptions } from "@acme/storage";
import {
  createFileCopyStorage,
  createR2CopyStorage,
  type CopyObject,
  type PublicCopyStorage,
} from "./public-copy-storage.ts";
import {
  SETTINGS_SCHEMA_VERSION,
  productSettingsSchema,
  type ConsumerLimits,
  publishedSettingsEnvelopeSchema,
  type ProductSettings,
  type PublishedSettingsEnvelope,
} from "@acme/config";

import { createLogger } from "@acme/logger";

type StoreLogger = { error(bindings: { errCode: string }, message: string): void };

function errorCodeOf(error: unknown): string {
  return error instanceof Error ? error.name : "UNKNOWN_ERROR";
}

type UnavailableReason = "MISSING_COPY" | "INVALID_COPY" | "UNREADABLE_COPY";
const unavailableMessages: Record<UnavailableReason, string> = {
  MISSING_COPY: "Public settings copy is missing.",
  INVALID_COPY: "Public settings copy is invalid.",
  UNREADABLE_COPY: "Public settings copy could not be read.",
};

export class PublicSettingsUnavailableError extends Error {
  readonly code = "SERVICE_UNAVAILABLE" as const;
  readonly reason: UnavailableReason;

  constructor(reason: UnavailableReason) {
    super(unavailableMessages[reason]);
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

function parseCopy(body: string): PublishedSettingsEnvelope | undefined {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(body);
  } catch {
    return undefined;
  }
  const envelope = publishedSettingsEnvelopeSchema.safeParse(parsedJson);
  return envelope.success ? envelope.data : undefined;
}

const serializeCopy = (envelope: PublishedSettingsEnvelope) => JSON.stringify(envelope, null, 2);

export type InitializeResult =
  | { readonly status: "initialized"; readonly activeVersion: 0 }
  | { readonly status: "already_initialized" };

/** Explicit fresh setup. Creates the copy only when absent and never replaces an existing one. */
export async function initializePublicCopy(
  target: string | PublicCopyStorage,
  settings: ProductSettings,
  publishedAt: string,
): Promise<InitializeResult> {
  const storage = typeof target === "string" ? createFileCopyStorage(target) : target;
  const envelope = publishedSettingsEnvelopeSchema.parse({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settingsVersion: 0,
    settings: productSettingsSchema.parse(settings),
    publishedAt,
  });
  const outcome = await storage.put(serializeCopy(envelope), { ifNoneMatch: "*" });
  return outcome === "written" ? { status: "initialized", activeVersion: 0 } : { status: "already_initialized" };
}

const pending: DeliveryResult = { status: "pending_delivery" };
const delivered = (activeVersion: number, skippedAsStale: boolean): DeliveryResult => ({
  status: "delivered",
  activeVersion,
  skippedAsStale,
});

type VersionMemory = {
  remember(envelope: PublishedSettingsEnvelope): PublishedSettingsEnvelope;
  last(): PublishedSettingsEnvelope | undefined;
};

function createVersionMemory(logger: StoreLogger): VersionMemory {
  let lastValid: PublishedSettingsEnvelope | undefined;
  return {
    remember(envelope) {
      if (lastValid === undefined || envelope.settingsVersion >= lastValid.settingsVersion) lastValid = envelope;
      else logger.error({ errCode: "OLDER_COPY" }, "Ignoring public settings copy older than the served version");
      return lastValid;
    },
    last: () => lastValid,
  };
}

async function readDurableCopy(storage: PublicCopyStorage): Promise<PublishedSettingsEnvelope> {
  let object: CopyObject | undefined;
  try {
    object = await storage.get();
  } catch {
    throw new PublicSettingsUnavailableError("UNREADABLE_COPY");
  }
  if (object === undefined) throw new PublicSettingsUnavailableError("MISSING_COPY");
  const envelope = parseCopy(object.body);
  if (envelope === undefined) throw new PublicSettingsUnavailableError("INVALID_COPY");
  return envelope;
}

/** Settles delivery against a valid copy at the same or a newer version. Lower versions need a write. */
function settleAgainstCopy(
  current: PublishedSettingsEnvelope | undefined,
  candidate: PublishedSettingsEnvelope,
  logger: StoreLogger,
): DeliveryResult | undefined {
  if (current === undefined || current.settingsVersion < candidate.settingsVersion) return undefined;
  if (current.settingsVersion > candidate.settingsVersion || serializeCopy(current) === serializeCopy(candidate)) {
    return delivered(current.settingsVersion, true);
  }
  logger.error({ errCode: "CONFLICTING_COPY" }, "Public settings copy holds different content for this version");
  return pending;
}

/**
 * How many times delivery re-reads the copy and retries its conditional write after losing it (phase 5 decision
 * D-039). A retry follows only a refused precondition, so the lost write did not happen; any other failure leaves
 * delivery pending.
 */
type DeliveryBudget = ConsumerLimits["settingsDelivery"];

type DeliveryContext = { storage: PublicCopyStorage; memory: VersionMemory; logger: StoreLogger };

async function attemptDelivery(
  context: DeliveryContext,
  candidate: PublishedSettingsEnvelope,
): Promise<DeliveryResult | undefined> {
  const object = await context.storage.get();
  const current = object === undefined ? undefined : parseCopy(object.body);
  const settled = settleAgainstCopy(current, candidate, context.logger);
  if (settled !== undefined) {
    if (current !== undefined && settled.status === "delivered") context.memory.remember(current);
    return settled;
  }
  if (object !== undefined && current === undefined) {
    context.logger.error({ errCode: "INVALID_COPY" }, "Replacing unreadable public settings copy");
  }
  const condition = object === undefined ? { ifNoneMatch: "*" as const } : { ifMatch: object.etag };
  if ((await context.storage.put(serializeCopy(candidate), condition)) !== "written") return undefined;
  context.memory.remember(candidate);
  return delivered(candidate.settingsVersion, false);
}

async function deliverConditionally(
  context: DeliveryContext,
  envelope: PublishedSettingsEnvelope,
  { maxAttempts }: DeliveryBudget,
): Promise<DeliveryResult> {
  const validated = publishedSettingsEnvelopeSchema.safeParse(envelope);
  if (!validated.success) return pending;
  try {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const result = await attemptDelivery(context, validated.data);
      if (result !== undefined) return result;
    }
    context.logger.error({ errCode: "CONTENDED_COPY" }, "Public settings copy kept changing; leaving pending");
  } catch (error) {
    context.logger.error({ errCode: errorCodeOf(error) }, "Public settings copy delivery failed; leaving pending");
  }
  return pending;
}

/**
 * Serves the durable copy, falling back to the last valid copy in memory once one was read.
 * Delivery uses conditional writes, re-reads after contention and never lowers the version.
 */
export function createPublicSettingsStore(
  storage: PublicCopyStorage,
  delivery: DeliveryBudget,
  logger: StoreLogger = createLogger(),
): PublicSettingsStore {
  const context: DeliveryContext = { storage, memory: createVersionMemory(logger), logger };
  return {
    async read() {
      try {
        return context.memory.remember(await readDurableCopy(storage));
      } catch (error) {
        const lastValid = context.memory.last();
        if (lastValid === undefined || !(error instanceof PublicSettingsUnavailableError)) throw error;
        logger.error({ errCode: error.reason }, "Serving last valid public settings from memory");
        return lastValid;
      }
    },
    deliver: (envelope) => deliverConditionally(context, envelope, delivery),
  };
}

export function createFilePublicSettingsStore(
  filePath: string,
  delivery: DeliveryBudget,
  logger: StoreLogger = createLogger(),
): PublicSettingsStore {
  return createPublicSettingsStore(createFileCopyStorage(filePath), delivery, logger);
}

/** A durable copy and the delivery budget its conditional writes run within, which comes with it. */
export type DurableCopyTarget = {
  publicSettingsBucket?: R2ObjectStoreOptions | undefined;
  publicSettingsCopyFile?: string | undefined;
  settingsDelivery: DeliveryBudget;
};

/** The configured durable copy: the private settings bucket when bound, else a file. */
export function createDurablePublicSettingsStore(
  target: DurableCopyTarget,
  logger: StoreLogger = createLogger(),
): PublicSettingsStore | undefined {
  if (target.publicSettingsBucket !== undefined) {
    return createPublicSettingsStore(
      createR2CopyStorage(target.publicSettingsBucket),
      target.settingsDelivery,
      logger,
    );
  }
  if (target.publicSettingsCopyFile === undefined) return undefined;
  return createFilePublicSettingsStore(target.publicSettingsCopyFile, target.settingsDelivery, logger);
}

/** Used when no durable copy is configured outside the local profile. Nothing is seeded. */
export const unconfiguredPublicSettingsStore: PublicSettingsStore = {
  read: () => Promise.reject(new PublicSettingsUnavailableError("MISSING_COPY")),
  deliver: () => Promise.resolve(pending),
};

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
