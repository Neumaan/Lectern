export type VerifyWorkspaceSession = (authorization: string | undefined) => Promise<boolean>;

export function createWorkspaceAuth(verify: (token: string) => Promise<boolean>): VerifyWorkspaceSession {
  return async (authorization) => {
    const token = /^Bearer ([A-Za-z0-9._~-]{1,4096})$/iu.exec(authorization ?? "")?.[1];
    return token === undefined ? false : verify(token);
  };
}
