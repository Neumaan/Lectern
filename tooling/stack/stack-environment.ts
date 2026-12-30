import { tmpdir } from "node:os";
import { join } from "node:path";
import { localStack } from "@acme/local-stack";

type AppName = keyof typeof localStack.ports;
export type EnvironmentSettings = {
  dodo?: { apiBaseUrl: string; apiKey: string };
  host: string;
  workspaceHost: string;
  ports: Readonly<Record<AppName, number>>;
};

/** Only `pnpm settings:init` creates the copy; starting the stack never seeds it. */
function localPublicCopyFile(): string {
  return process.env["PUBLIC_SETTINGS_COPY_FILE"] ?? join(tmpdir(), localStack.publicSettingsCopyName);
}

export function childEnv(app: { name: AppName }, settings: EnvironmentSettings): NodeJS.ProcessEnv {
  const localEnv = { ...process.env, DODO_API_KEY: undefined, DODO_API_BASE_URL: undefined };
  const siteOrigin = `http://${settings.host}:${settings.ports.site}`;
  const webOrigin = `http://${settings.workspaceHost}:${settings.ports.web}`;
  const apiOrigin = `http://${settings.host}:${settings.ports.api}`;
  if (app.name === "api") {
    return {
      ...localEnv,
      APP_PROFILE: "local",
      DODO_API_KEY: settings.dodo?.apiKey,
      DODO_API_BASE_URL: settings.dodo?.apiBaseUrl,
      HOST: settings.host,
      PORT: String(settings.ports.api),
      WORKSPACE_ORIGIN: webOrigin,
      PUBLIC_SITE_ORIGIN: siteOrigin,
      PUBLIC_SETTINGS_COPY_FILE:
        process.env["PRODUCT_SETTINGS_JSON"] === undefined ? localPublicCopyFile() : undefined,
    };
  }
  if (app.name === "web") {
    return {
      ...localEnv,
      APP_PROFILE: "local",
      VITE_PUBLIC_SITE_ORIGIN: siteOrigin,
      VITE_API_ORIGIN: apiOrigin,
    };
  }
  return {
    ...localEnv,
    APP_PROFILE: "local",
    PUBLIC_SITE_ORIGIN: siteOrigin,
    PUBLIC_API_ORIGIN: apiOrigin,
    PUBLIC_WORKSPACE_URL: `${webOrigin}/app`,
  };
}
