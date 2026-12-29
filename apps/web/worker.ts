import {
  limitsFor,
  parseLimitsEnv,
  parseReleaseIdentity,
  parseWorkspaceProxySecretEnv,
  parseWorkspaceWorkerEnv,
  type EnvRecord,
} from "@acme/config";
import { guardRequest } from "./workspace-guard.ts";

/** Cloudflare's binding to the workspace build output. */
type AssetStore = { fetch(request: Request): Promise<Response> };
type WorkspaceBindings = { ASSETS: AssetStore } & Readonly<Record<string, unknown>>;

/** workerd records a reported error in the Worker's logs without failing the response, as browsers do (D-037). */
declare const reportError: (error: Error) => void;

/** The header Cloudflare sets to the visitor's address, over any value the visitor sent. */
const visitorAddressHeader = "cf-connecting-ip";

/** The Worker's settings, from its committed `vars`, its secrets and the deploy's `--var` flags. */
export function loadWorkspaceWorkerEnv(env: EnvRecord) {
  return {
    proxySecret: parseWorkspaceProxySecretEnv(env),
    apiOrigin: parseWorkspaceWorkerEnv(env).apiOrigin,
    limits: limitsFor("workspaceAccess", parseLimitsEnv(env)),
    // The deploy passes the revision as the RELEASE binding, as it does for the site Worker.
    release: parseReleaseIdentity({ APP_ENVIRONMENT: env["APP_ENVIRONMENT"], RELEASE_IDENTITY: env["RELEASE"] }),
  };
}

function textBindings(env: WorkspaceBindings): EnvRecord {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

const missingProxySecretWarning =
  "WORKSPACE_PROXY_SECRET is not set, so the API counts every visitor's sign-ins against one address.";

/** Runs the workspace access check in front of the asset binding, as the Vite servers run it in front of theirs. */
export function createWorkspaceWorker(report: (error: Error) => void) {
  let warned = false;
  const warnOnce = (message: string) => {
    if (!warned) report(new Error(message));
    warned = true;
  };
  return {
    async fetch(request: Request, env: WorkspaceBindings) {
      const guard = {
        ...loadWorkspaceWorkerEnv(textBindings(env)),
        development: false,
        logger: { warn: (message: string) => report(new Error(message)) },
      };
      if (guard.proxySecret === undefined) warnOnce(missingProxySecretWarning);
      const visitorAddress = request.headers.get(visitorAddressHeader) ?? undefined;
      const { decision, headers } = await guardRequest(guard, request, visitorAddress);
      const served =
        decision.kind === "response"
          ? decision.response
          : await env.ASSETS.fetch(
              decision.kind === "asset" ? request : new Request(new URL(decision.path, request.url), request),
            );
      const response = new Response(served.body, served);
      for (const [name, value] of headers) {
        if (name !== "set-cookie") response.headers.set(name, value);
      }
      for (const cookie of headers.getSetCookie()) response.headers.append("set-cookie", cookie);
      return response;
    },
  };
}

export default createWorkspaceWorker((error) => reportError(error));
