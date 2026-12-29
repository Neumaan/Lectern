import { workspaceClientAddressHeader, workspaceProxySecretHeader } from "@acme/api-contract";

/** The visitor behind a session request. The secret proves to the API that this server reports the address. */
export type Visitor = { address: string; proxySecret: string };

/** Names the visitor to the API, which counts session requests by address and otherwise sees only this server. */
export function visitorHeaders(visitor: Visitor | undefined): Record<string, string> {
  return visitor === undefined
    ? {}
    : { [workspaceClientAddressHeader]: visitor.address, [workspaceProxySecretHeader]: visitor.proxySecret };
}

export function pickHeaders(source: Headers, names: readonly string[]): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const name of names) {
    const value = source.get(name);
    if (value !== null) picked[name] = value;
  }
  return picked;
}

export function copyResponseHeaders(source: Headers, names: readonly string[]): Headers {
  const headers = new Headers();
  for (const name of names) {
    const value = source.get(name);
    if (value !== null) headers.set(name, value);
  }
  return headers;
}

export function joinBodyChunks(chunks: readonly Uint8Array[], total: number): Uint8Array<ArrayBuffer> {
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function readCappedBody(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | "too-large" | undefined> {
  if (Number(request.headers.get("content-length")) > maxBytes) return "too-large";
  const reader = request.body?.getReader();
  if (reader === undefined) return undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return "too-large";
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  return total === 0 ? undefined : joinBodyChunks(chunks, total);
}
