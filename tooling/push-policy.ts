import { readFileSync } from "node:fs";

export function targetsMain(updates: string) {
  return updates.split("\n").some((line) => line.split(" ")[2] === "refs/heads/main");
}

export function rejectMain(updates: string, write: (message: string) => void) {
  if (!targetsMain(updates)) return 0;
  write("Direct pushes to main are blocked. Open a pull request from stage to main.\n");
  return 1;
}

if (import.meta.main)
  process.exitCode = rejectMain(readFileSync(0).toString(), (message) => process.stderr.write(message));
