import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseProductSettingsEnv, resolveProfile } from "@acme/config";
import { localStack } from "@acme/local-stack";
import { createLogger } from "@acme/logger";
import { isHosted, loadPublicSettingsEnv, loadSettingsBucketEnv } from "./env.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createFileCopyStorage, createR2CopyStorage, type PublicCopyStorage } from "./public-copy-storage.ts";
import { initializePublicCopy } from "./public-settings-store.ts";

type InitLogger = {
  info(bindings: object, message: string): void;
  error(bindings: object, message: string): void;
};

// Hosted environments keep the copy in the private settings bucket; local and CI keep it in a file.
function resolveCopyStorage(env: NodeJS.ProcessEnv): PublicCopyStorage {
  const { PUBLIC_SETTINGS_COPY_FILE } = loadPublicSettingsEnv(env);
  const settingsBucket = loadSettingsBucketEnv(env, isHosted(env));
  if (settingsBucket !== undefined) {
    return createR2CopyStorage({ binding: settingsBucket, ...loadOutboundBudgets(env).r2 });
  }
  if (PUBLIC_SETTINGS_COPY_FILE !== undefined) return createFileCopyStorage(PUBLIC_SETTINGS_COPY_FILE);
  if (resolveProfile(env) === "local")
    return createFileCopyStorage(join(tmpdir(), localStack.publicSettingsCopyName));
  throw new Error("Invalid configuration. Fields: PUBLIC_SETTINGS_COPY_FILE");
}

/** Explicit fresh setup of the public settings copy. Never replaces an existing copy. */
export async function runPublicSettingsInit(
  env: NodeJS.ProcessEnv,
  logger: InitLogger = createLogger(),
  now: () => Date = () => new Date(),
): Promise<number> {
  try {
    const target = resolveCopyStorage(env);
    const result = await initializePublicCopy(target, parseProductSettingsEnv(env), now().toISOString());
    if (result.status === "initialized") {
      logger.info({ status: result.status, settingsVersion: 0 }, "Public settings copy initialized");
    } else {
      logger.info({ status: result.status }, "Public settings copy already exists; left unchanged");
    }
    return 0;
  } catch (error) {
    // Typed provider failures carry no message; their name says which failure it was.
    const reason = error instanceof Error ? error.message || error.name : "Unknown error";
    logger.error({}, `Public settings initialization failed: ${reason}`);
    return 1;
  }
}
