import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SETTINGS_SCHEMA_VERSION, defaultProductSettings, publishedSettingsEnvelopeSchema } from "@acme/config";
import type { localStack } from "@acme/local-stack";

type AppName = keyof typeof localStack.ports;
type EnvironmentSettings = {
  host: string;
  workspaceHost: string;
  ports: Readonly<Record<AppName, number>>;
};
const defaultPublicCopyFile = join(tmpdir(), "slides-public-settings-copy.json");

function ensureLocalPublicCopyFile(): string {
  const configured = process.env["PUBLIC_SETTINGS_COPY_FILE"];
  if (configured !== undefined) return configured;
  if (!existsSync(defaultPublicCopyFile)) {
    mkdirSync(dirname(defaultPublicCopyFile), { recursive: true });
    const envelope = publishedSettingsEnvelopeSchema.parse({
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      settingsVersion: 0,
      settings: defaultProductSettings,
      publishedAt: new Date().toISOString(),
    });
    writeFileSync(defaultPublicCopyFile, JSON.stringify(envelope, null, 2), "utf8");
  }
  return defaultPublicCopyFile;
}

export function childEnv(app: { name: AppName }, settings: EnvironmentSettings): NodeJS.ProcessEnv {
  const siteOrigin = `http://${settings.host}:${settings.ports.site}`;
  const webOrigin = `http://${settings.workspaceHost}:${settings.ports.web}`;
  const apiOrigin = `http://${settings.host}:${settings.ports.api}`;
  if (app.name === "api") {
    return {
      ...process.env,
      APP_PROFILE: "local",
      HOST: settings.host,
      PORT: String(settings.ports.api),
      WORKSPACE_ORIGIN: webOrigin,
      PUBLIC_SITE_ORIGIN: siteOrigin,
      PUBLIC_SETTINGS_COPY_FILE:
        process.env["PRODUCT_SETTINGS_JSON"] === undefined ? ensureLocalPublicCopyFile() : undefined,
    };
  }
  if (app.name === "web") {
    return {
      ...process.env,
      APP_PROFILE: "local",
      VITE_PUBLIC_SITE_ORIGIN: siteOrigin,
      VITE_API_ORIGIN: apiOrigin,
    };
  }
  return {
    ...process.env,
    APP_PROFILE: "local",
    PUBLIC_SITE_ORIGIN: siteOrigin,
    PUBLIC_API_ORIGIN: apiOrigin,
    PUBLIC_WORKSPACE_URL: `${webOrigin}/app`,
  };
}
