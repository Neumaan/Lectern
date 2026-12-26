import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import {
  parseReleasePredecessor,
  readReleasePredecessor,
  releasePredecessorSchema,
  writeReleasePredecessor,
  type ReleasePredecessor,
} from "./predecessor.ts";

async function file() {
  const folder = await mkdtemp(join(tmpdir(), "slides-release-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  return join(folder, "predecessor.json");
}

const available: ReleasePredecessor = {
  schemaVersion: 1,
  status: "available",
  candidate: "3".repeat(40),
  release: "2".repeat(40),
  recordedAt: "2026-12-26T06:30:00.000Z",
};

test("writes a predecessor record that reads back unchanged", async () => {
  const path = await file();
  await writeReleasePredecessor(path, available);
  expect(JSON.parse(await readFile(path, "utf8"))).toEqual(available);
  expect(await readReleasePredecessor(path)).toEqual(available);
  const none: ReleasePredecessor = {
    schemaVersion: 1,
    status: "none",
    candidate: available.candidate,
    reason: "mixed-revisions",
    recordedAt: available.recordedAt,
  };
  await writeReleasePredecessor(path, none);
  expect(await readReleasePredecessor(path)).toEqual(none);
});

test.each([
  { ...available, release: "stage" },
  { ...available, schemaVersion: 2 },
  { ...available, status: "none" },
  { ...available, host: "api-staging.example.test" },
])("rejects a predecessor file it cannot trust: %o", async (record) => {
  const path = await file();
  await writeFile(path, JSON.stringify(record));
  await expect(readReleasePredecessor(path)).rejects.toThrow("Invalid release predecessor record.");
});

test("parses a predecessor record that rollback received as a job output", () => {
  expect(parseReleasePredecessor(JSON.parse(JSON.stringify(available)))).toEqual(available);
  expect(releasePredecessorSchema.safeParse({ ...available, release: "stage" }).success).toBe(false);
  expect(() => parseReleasePredecessor({ ...available, status: "none" })).toThrow(
    "Invalid release predecessor record.",
  );
});
