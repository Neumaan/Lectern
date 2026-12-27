import type { PublicLocalization } from "@acme/config";
import { formatBytes } from "./lib/format.ts";

/** Formats a byte count in binary units, with the number written in the configured locale. */
export function formatByteSize(bytes: number, localization?: PublicLocalization) {
  return formatBytes(bytes, localization);
}
