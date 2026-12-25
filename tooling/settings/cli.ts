import { runPublicSettingsInit } from "../../apps/api/src/initialize-public-settings.ts";

/** `pnpm settings:init`: explicit, create-only setup of the public settings copy. */
if (import.meta.main) process.exitCode = await runPublicSettingsInit(process.env);
