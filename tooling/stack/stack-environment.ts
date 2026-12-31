import { tmpdir } from "node:os";
import { join } from "node:path";
import { localStack } from "@acme/local-stack";

type AppName = keyof typeof localStack.ports;
type EnvironmentSettings = {
  host: string;
  workspaceHost: string;
  ports: Readonly<Record<AppName, number>>;
};

/** Only `pnpm settings:init` creates the copy; starting the stack never seeds it. */
function localPublicCopyFile(): string {
  return process.env["PUBLIC_SETTINGS_COPY_FILE"] ?? join(tmpdir(), localStack.publicSettingsCopyName);
}

export function childEnv(app: { name: AppName }, settings: EnvironmentSettings): NodeJS.ProcessEnv {
  const siteHost = settings.workspaceHost === localStack.workspaceHost ? localStack.siteHost : settings.host;
  const siteOrigin = `http://${siteHost}:${settings.ports.site}`;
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
        process.env["PRODUCT_SETTINGS_JSON"] === undefined ? localPublicCopyFile() : undefined,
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
