import { workspaceSessionCookie } from "@acme/auth";
import { appOrigin } from "../../config/ui-routes.ts";
import { approvedClerkToken } from "../fakes/clerk.ts";

type AuditBrowser = {
  setCookie(cookie: {
    name: string;
    value: string;
    domain: string;
    path: string;
    httpOnly: boolean;
    sameSite: "Lax";
  }): Promise<void>;
};

async function installSession(browser: AuditBrowser, { url }: { url: string }) {
  const origin = appOrigin("web");
  if (new URL(url).origin !== origin) return;
  await browser.setCookie({
    name: workspaceSessionCookie,
    value: approvedClerkToken,
    domain: new URL(origin).hostname,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });
}

// Lighthouse CI loads this script through require().
export { installSession as default, installSession as "module.exports" };
