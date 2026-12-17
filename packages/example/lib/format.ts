const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, useGrouping: false });

export function formatBytes(bytes: number) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) throw new RangeError("Use a nonnegative whole byte count.");

  let value = bytes;
  let unit = units[0];
  for (const next of units.slice(1)) {
    if (value < 1024) break;
    value /= 1024;
    unit = next;
  }
  return `${format.format(value)} ${unit}`;
}
