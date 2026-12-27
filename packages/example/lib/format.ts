import { defaultLocalization, type PublicLocalization } from "@acme/config";

const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];

export function formatBytes(bytes: number, localization: PublicLocalization = defaultLocalization) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) throw new RangeError("Use a nonnegative whole byte count.");

  const format = new Intl.NumberFormat(localization.locale, { maximumFractionDigits: 1, useGrouping: false });
  let value = bytes;
  let unit = units[0];
  for (const next of units.slice(1)) {
    if (value < 1024) break;
    value /= 1024;
    unit = next;
  }
  return `${format.format(value)} ${unit}`;
}
