import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseProductSettingsEnv, resolveProfile } from "@acme/config";
import { localStack } from "@acme/local-stack";
import { createLogger } from "@acme/logger";
import { loadPublicSettingsEnv } from "./env.ts";
import { initializePublicCopy } from "./public-settings-store.ts";

type InitLogger = {
  info(bindings: object, message: string): void;
  error(bindings: object, message: string): void;
};

function resolveCopyFile(env: NodeJS.ProcessEnv): string {
  const { PUBLIC_SETTINGS_COPY_FILE } = loadPublicSettingsEnv(env);
  if (PUBLIC_SETTINGS_COPY_FILE !== undefined) return PUBLIC_SETTINGS_COPY_FILE;
  if (resolveProfile(env) === "local") return join(tmpdir(), localStack.publicSettingsCopyName);
  throw new Error("Invalid configuration. Fields: PUBLIC_SETTINGS_COPY_FILE");
}

/** Explicit fresh setup of the public settings copy. Never replaces an existing copy. */
export async function runPublicSettingsInit(
  env: NodeJS.ProcessEnv,
  logger: InitLogger = createLogger(),
  now: () => Date = () => new Date(),
): Promise<number> {
  try {
    const target = resolveCopyFile(env);
    const result = await initializePublicCopy(target, parseProductSettingsEnv(env), now().toISOString());
    if (result.status === "initialized") {
      logger.info({ status: result.status, settingsVersion: 0 }, "Public settings copy initialized");
    } else {
      logger.info({ status: result.status }, "Public settings copy already exists; left unchanged");
    }
    return 0;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Unknown error";
    logger.error({}, `Public settings initialization failed: ${reason}`);
    return 1;
  }
}
