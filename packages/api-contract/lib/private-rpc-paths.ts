/** Every private procedure lives under this path, behind the workspace server. */
export const privateRpcPrefix = "/private/rpc";

/** Whether a path is a private procedure, or the prefix itself. */
export function isPrivateRpcPath(path: string): boolean {
  return path === privateRpcPrefix || path.startsWith(`${privateRpcPrefix}/`);
}
