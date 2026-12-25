export const workspaceSessionCookie = "lectern_session";
export const workspaceSessionLifetimeSeconds = 8 * 60 * 60;
const sessionTokenPattern = /^[A-Za-z0-9._~-]{1,4096}$/u;

export type WorkspaceSessionGrant = { token: string; maxAgeSeconds: number };
export type WorkspaceAuth = {
  /** Accepts a workspace session or a fresh browser session from the identity provider. */
  verify(authorization: string | undefined): Promise<boolean>;
  /** Trades a fresh browser session for a workspace session that is stored in the host cookie. */
  exchange(authorization: string | undefined): Promise<WorkspaceSessionGrant | undefined>;
};
type TokenChecks = {
  verify(token: string): Promise<boolean>;
  exchange(token: string): Promise<WorkspaceSessionGrant | undefined>;
};

function bearerToken(authorization: string | undefined) {
  const token = /^Bearer (.+)$/iu.exec(authorization ?? "")?.[1];
  return token && sessionTokenPattern.test(token) ? token : undefined;
}

export function createWorkspaceAuth(checks: TokenChecks): WorkspaceAuth {
  return {
    async verify(authorization) {
      const token = bearerToken(authorization);
      return token ? checks.verify(token) : false;
    },
    async exchange(authorization) {
      const token = bearerToken(authorization);
      const grant = token ? await checks.exchange(token) : undefined;
      return grant && sessionTokenPattern.test(grant.token) ? grant : undefined;
    },
  };
}

export function workspaceCookieAuthorization(cookie: string | undefined): string | undefined {
  const prefix = `${workspaceSessionCookie}=`;
  const matches = cookie
    ?.split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  if (matches?.length !== 1) return undefined;
  const token = matches[0]?.slice(prefix.length);
  return token && sessionTokenPattern.test(token) ? `Bearer ${token}` : undefined;
}
