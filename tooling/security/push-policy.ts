import { readFileSync } from "node:fs";

export function targetsMain(updates: string) {
  return updates.split(/\r?\n/u).some((line) => line.trim().split(/\s+/u)[2] === "refs/heads/main");
}

export function rejectMain(updates: string, write: (message: string) => void) {
  if (!targetsMain(updates)) return 0;
  write("Direct pushes to main are blocked. Open a pull request from stage to main.\n");
  return 1;
}

export function reportMain(updates: string) {
  return rejectMain(updates, (message) => process.stderr.write(message));
}

if (import.meta.main) process.exitCode = reportMain(readFileSync(0).toString());
