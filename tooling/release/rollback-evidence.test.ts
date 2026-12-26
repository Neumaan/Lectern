import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { writeEvidence, type EvidenceDraft } from "./rollback-evidence.ts";

const recordedAt = new Date("2026-12-26T09:30:00.000Z");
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
  const file = await writeEvidence(join(directory, "nested"), recordedAt, draft);
  expect(file).toBe(join(directory, "nested", "rollback-2026-12-26T09-30-00-000Z.json"));
  expect(JSON.parse(await readFile(file, "utf8"))).toEqual({
    recordVersion: 1,
    recordedAt: "2026-12-26T09:30:00.000Z",
    ...draft,
  });
});

test("keeps the earlier record when a rerun lands on the same timestamp", async () => {
  const first = await writeEvidence(directory, recordedAt, draft);
  await expect(writeEvidence(directory, recordedAt, { ...draft, result: "proceed" })).rejects.toThrow("EEXIST");
  expect(JSON.parse(await readFile(first, "utf8"))).toMatchObject({ result: "ambiguous-failure" });
});

test.each(["https://api-staging.example.test", "main", ""])(
  "still writes the record, without the value, when the candidate %j is not a revision",
  async (invalid) => {
    const file = await writeEvidence(directory, recordedAt, { ...draft, candidate: invalid });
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
  await expect(writeEvidence(directory, recordedAt, unsafe)).rejects.toThrow();
  expect(await readdir(directory)).toEqual([]);
});
