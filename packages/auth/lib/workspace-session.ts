export const workspaceSessionCookie = "lectern_session";
const sessionTokenPattern = /^[A-Za-z0-9._~-]{1,4096}$/u;
export type VerifyWorkspaceSession = (authorization: string | undefined) => Promise<boolean>;

export function createWorkspaceAuth(verify: (token: string) => Promise<boolean>): VerifyWorkspaceSession {
  return async (authorization) => {
    const token = /^Bearer (.+)$/iu.exec(authorization ?? "")?.[1];
    return token && sessionTokenPattern.test(token) ? verify(token) : false;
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
