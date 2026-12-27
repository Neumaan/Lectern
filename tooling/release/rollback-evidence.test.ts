import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { writeEvidence, type EvidenceDraft } from "./rollback-evidence.ts";

const recordedAt = new Date("2026-12-26T09:30:00.000Z");
const run = { recordedAt, runId: "run-1" };
const identities = { api: null, site: "unrecognized", guest: "unrecognized", workspace: "a".repeat(40) };
const candidateSmoke = { result: "failed", cause: "ambiguous", categories: ["https", "unreachable"] } as const;
const draft: EvidenceDraft = {
  kind: "rollback",
  environment: "staging",
  candidate: "c".repeat(40),
  predecessor: { status: "available", release: "a".repeat(40) },
  versions: { before: { appliedMigrations: ["0001_app_schema.sql"], settingsVersion: 3 } },
  activations: [],
  stepFailures: [],
  candidateSmoke: { ...candidateSmoke, categories: [...candidateSmoke.categories] },
  identities,
  result: "ambiguous-failure",
};
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "rollback-evidence-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

test("writes one timestamped record of the run into a new file", async () => {
  const file = await writeEvidence(join(directory, "nested"), run, draft);
  expect(file).toBe(join(directory, "nested", "rollback-2026-12-26T09-30-00-000Z-run-1.json"));
  expect(JSON.parse(await readFile(file, "utf8"))).toEqual({
    recordVersion: 1,
    recordedAt: "2026-12-26T09:30:00.000Z",
    runId: "run-1",
    ...draft,
  });
});

test("keeps both records when a rerun lands on the same millisecond with its own run ID", async () => {
  const first = await writeEvidence(directory, run, draft);
  const second = await writeEvidence(directory, { recordedAt, runId: "run-2" }, { ...draft, result: "proceed" });
  expect(second).not.toBe(first);
  expect(JSON.parse(await readFile(first, "utf8"))).toMatchObject({ result: "ambiguous-failure" });
  expect(JSON.parse(await readFile(second, "utf8"))).toMatchObject({ runId: "run-2", result: "proceed" });
});

test("never overwrites a record, even when a run ID repeats", async () => {
  const first = await writeEvidence(directory, run, draft);
  await expect(writeEvidence(directory, run, { ...draft, result: "proceed" })).rejects.toThrow("EEXIST");
  expect(JSON.parse(await readFile(first, "utf8"))).toMatchObject({ result: "ambiguous-failure" });
});

test.each(["../escape", "Run 1", ""])("refuses the run ID %j before writing anything", async (runId) => {
  await expect(writeEvidence(directory, { recordedAt, runId }, draft)).rejects.toThrow();
  expect(await readdir(directory)).toEqual([]);
});

test.each(["https://api-staging.example.test", "main", ""])(
  "still writes the record, without the value, when the candidate %j is not a revision",
  async (invalid) => {
    const file = await writeEvidence(directory, run, { ...draft, candidate: invalid });
    const written = await readFile(file, "utf8");
    expect(JSON.parse(written)).toMatchObject({ candidate: null, result: "ambiguous-failure" });
    expect(written).not.toContain("api-staging");
  },
);

test.each([
  ["a provider message", { ...draft, message: "refused token=secret-value" }],
  ["a host as a reported identity", { ...draft, identities: { ...identities, api: "https://api.test" } }],
  [
    "a connection string as a migration",
    { ...draft, versions: { before: { appliedMigrations: ["postgres://user:pass@db/x"], settingsVersion: 3 } } },
  ],
])("writes nothing for a draft carrying %s", async (_case, unsafe) => {
  await expect(writeEvidence(directory, run, unsafe)).rejects.toThrow();
  expect(await readdir(directory)).toEqual([]);
});
