import { formatBytes } from "./lib/format.ts";

export function formatByteSize(bytes: number) {
  return formatBytes(bytes);
}
