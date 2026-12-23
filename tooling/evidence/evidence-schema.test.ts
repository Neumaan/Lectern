import { expect, test } from "vitest";
import {
  branch,
  coverageReport,
  manifest,
  mutationReport,
  mutationStatus,
  position,
  positions,
} from "./evidence-schema.ts";

test("validates coverage positions and branch shapes", () => {
  expect(position.parse({ line: 3 })).toEqual({ line: 3 });
  expect(position.parse({})).toEqual({});
  expect(position.safeParse({ line: "3" }).success).toBe(false);
  expect(position.safeParse({ line: null }).success).toBe(false);
  expect(positions.parse({ start: { line: 1 }, end: { line: 2 } })).toEqual({
    start: { line: 1 },
    end: { line: 2 },
  });
  expect(positions.parse({ start: {}, end: {} })).toEqual({ start: {}, end: {} });
  expect(positions.safeParse({ start: { line: 1 } }).success).toBe(false);
  expect(positions.safeParse({ start: { line: 1 }, end: { line: "2" } }).success).toBe(false);

  const range = { start: { line: 4 }, end: { line: 9 } };
  const full = { loc: range, locations: [range], type: "if" };
  expect(branch.parse(full)).toEqual(full);
  expect(branch.parse({ loc: range, locations: [] })).toEqual({ loc: range, locations: [] });
  expect(branch.safeParse({ loc: range }).success).toBe(false);
  expect(branch.safeParse({ locations: [] }).success).toBe(false);
  expect(branch.safeParse({ loc: range, locations: [], type: 1 }).success).toBe(false);
});

test("validates coverage reports with nonnegative branch hit counts", () => {
  const range = { start: { line: 4 }, end: { line: 9 } };
  const report = {
    "src/a.ts": {
      branchMap: { "0": { loc: range, locations: [range] } },
      b: { "0": [1, 0] },
    },
  };
  expect(coverageReport.parse(report)).toEqual(report);
  expect(coverageReport.parse({})).toEqual({});
  expect(coverageReport.safeParse({ "a.ts": { branchMap: {} } }).success).toBe(false);
  expect(coverageReport.safeParse({ "a.ts": { b: {} } }).success).toBe(false);
  expect(coverageReport.safeParse({ "a.ts": { branchMap: {}, b: { "0": [-1] } } }).success).toBe(false);
  expect(coverageReport.safeParse({ "a.ts": { branchMap: {}, b: { "0": ["1"] } } }).success).toBe(false);
  expect(
    coverageReport.safeParse({ "a.ts": { branchMap: { "0": { loc: range, locations: "no" } }, b: {} } }).success,
  ).toBe(false);
});

test("accepts every mutation status and rejects unknown statuses", () => {
  const statuses = ["Killed", "Timeout", "Survived", "NoCoverage", "CompileError", "RuntimeError", "Ignored"];
  for (const status of statuses) expect(mutationStatus.parse(status)).toBe(status);
  for (const status of ["killed", "", "Other"]) {
    expect(mutationStatus.safeParse(status).success).toBe(false);
  }
});

test("validates mutation reports with optional test file counts", () => {
  const minimal = { files: {} };
  expect(mutationReport.parse(minimal)).toEqual(minimal);
  const full = {
    files: { "a.ts": { mutants: [{ status: "Killed" }, { status: "Survived" }] } },
    testFiles: { "a.test.ts": { tests: [1, "x", {}] } },
  };
  expect(mutationReport.parse(full)).toEqual(full);
  expect(mutationReport.safeParse({}).success).toBe(false);
  expect(mutationReport.safeParse({ files: { "a.ts": {} } }).success).toBe(false);
  expect(mutationReport.safeParse({ files: { "a.ts": { mutants: [{}] } } }).success).toBe(false);
  expect(mutationReport.safeParse({ files: { "a.ts": { mutants: [{ status: "Other" }] } } }).success).toBe(false);
  expect(mutationReport.safeParse({ files: {}, testFiles: { "a.test.ts": {} } }).success).toBe(false);
  expect(mutationReport.safeParse({ files: {}, testFiles: { "a.test.ts": { tests: "no" } } }).success).toBe(false);
  expect(mutationReport.safeParse({ files: {}, testFiles: [] }).success).toBe(false);
});

test("validates the package manifest used for tool versions", () => {
  const valid = {
    engines: { node: "26.15.1", pnpm: "12.29.0" },
    devDependencies: { typescript: "7.0.2", vitest: "5.1.2" },
  };
  expect(manifest.parse(valid)).toEqual(valid);
  expect(manifest.parse({ engines: valid.engines, devDependencies: {} })).toEqual({
    engines: valid.engines,
    devDependencies: {},
  });
  expect(manifest.safeParse({ engines: valid.engines }).success).toBe(false);
  expect(manifest.safeParse({ devDependencies: {} }).success).toBe(false);
  expect(manifest.safeParse({ engines: { node: "26.15.1" }, devDependencies: {} }).success).toBe(false);
  expect(manifest.safeParse({ engines: { node: "26", pnpm: 12 }, devDependencies: {} }).success).toBe(false);
  expect(manifest.safeParse({ engines: valid.engines, devDependencies: { vitest: 5 } }).success).toBe(false);
});
