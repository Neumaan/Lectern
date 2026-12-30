import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { release } from "node:os";
import { relative } from "node:path";
import type { z } from "zod";
import {
  coverageReport,
  manifest,
  mutationReport,
  type Branch,
  type BranchReport,
  type MutationReport,
  type Positions,
} from "./evidence-schema.ts";

type Lines = { start: number; end: number };
type SourceChange = { file: string; lines: Lines[] };
type Score = { passed: number; total: number };
type ReadText = (path: string, encoding: "utf8") => string;
type GitRunner = (
  command: string,
  args: string[],
  options: { encoding: "utf8"; maxBuffer: number },
) => { stdout: string; stderr: string; status: number | null; error?: Error };
type SpawnRunner = (
  command: string,
  args: string[],
  options: { stdio: "inherit" },
) => { error?: Error; status: number | null; signal: NodeJS.Signals | null };

const minimum = 90;
const changedSource =
  /^(?:(?:apps|packages|tooling|config)\/.*\.[cm]?[jt]sx?|playwright\.config\.ts|tests\/playwright\/setup\.ts)$/u;
const excluded =
  /(?:^|\/)(?:node_modules|dist|coverage|vendor|\.astro|\.turbo)\/|\.(?:d|test|spec|e2e)\.[cm]?[jt]sx?$/u;

export function isChangedSource(file: string) {
  return changedSource.test(file);
}
export function isExcludedSource(file: string) {
  return excluded.test(file);
}

export function changedLines(patch: string) {
  const ranges: Lines[] = [];
  for (const match of patch.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gmu)) {
    const start = Number(match[1]);
    const count = Number(match[2] ?? 1);
    if (count > 0) ranges.push({ start, end: start + count - 1 });
  }
  return ranges;
}

const fastScripts = ["format:check", "lint", "deps:check", "quality", "dup", "knip", "test:quality"];
const securityScripts = ["security:check", "workflows:check", "test:security", "typecheck"];
const reportScripts = ["test:coverage", "test:mutation", "test:stories", "test:e2e", "test:ui"];

function zeroCounts() {
  return { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0, CompileError: 0, RuntimeError: 0, Ignored: 0 };
}

export function mutationScore(report: MutationReport, changes: SourceChange[]) {
  const counts = zeroCounts();
  const survivors: string[] = [];
  const reviewFlags: string[] = [];
  const noMutants: string[] = [];
  for (const { file } of changes) {
    const mutants = report.files[file]?.mutants;
    if (!mutants || mutants.length === 0) {
      noMutants.push(file);
      continue;
    }
    for (const { status } of mutants) {
      counts[status] += 1;
      if (status === "Survived" || status === "NoCoverage") survivors.push(`${file}: ${status}`);
      else if (status !== "Killed") reviewFlags.push(`${file}: ${status}`);
    }
  }
  const passed = counts.Killed + counts.Timeout;
  const total = passed + counts.Survived + counts.NoCoverage;
  return { passed, total, survivors, reviewFlags, noMutants, counts };
}

function intersects(changes: Lines[], start: number, end: number) {
  return changes.some((line) => line.start <= end && line.end >= start);
}
function ifArmChanged(branch: Branch, location: Positions, changes: Lines[], start: number) {
  const end = location.end.line ?? Number.NaN;
  if (branch.type === "if" && location.start.line === start && end === branch.loc.end.line) {
    const alternate = branch.locations[1]?.start.line;
    return intersects(changes, start, alternate === undefined ? end : alternate - 1);
  }
  return intersects(changes, location.start.line ?? Number.NaN, end);
}

export function changedArm(branch: Branch, location: Positions, changes: Lines[]) {
  const start = branch.loc.start.line ?? Number.NaN;
  const firstArm = branch.locations[0]?.start.line ?? start;
  if (intersects(changes, start, firstArm)) return true;
  return ifArmChanged(branch, location, changes, start);
}

export function branchScore(file: BranchReport, changes: Lines[]) {
  const score: Score = { passed: 0, total: 0 };
  for (const [id, branch] of Object.entries(file.branchMap)) {
    const hits = file.b[id];
    if (!hits || hits.length !== branch.locations.length)
      throw new Error(`F5 coverage data is incomplete for branch ${id}.`);
    branch.locations.forEach((location, index) => {
      if (!changedArm(branch, location, changes)) return;
      score.total += 1;
      if ((hits[index] ?? 0) > 0) score.passed += 1;
    });
  }
  return score;
}

const gitOptions = { encoding: "utf8" as const, maxBuffer: 32 * 1024 * 1024 };
const defaultGit: GitRunner = (command, args, options) => spawnSync(command, args, options);

export function git(args: string[], run: GitRunner = defaultGit) {
  const result = run("git", args, gitOptions);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || `git ${args[0]} failed.`);
  return result.stdout;
}

export function sourceChanges(
  mergeBase: string,
  head: string,
  run: (args: string[]) => string = git,
): SourceChange[] {
  const diff = ["diff", "--no-ext-diff", "--find-renames", "--diff-filter=AMR", mergeBase, head];
  const entries = run([...diff, "--name-status", "-z"]).split("\0");
  const changes: SourceChange[] = [];
  for (let index = 0; index < entries.length - 1;) {
    const status = String(entries[index++]);
    const previous = String(entries[index++]);
    const file = status.startsWith("R") ? String(entries[index++]) : previous;
    if (!status || !previous || !file) throw new Error("Git returned an incomplete source diff entry.");
    if (!isChangedSource(file) || isExcludedSource(file)) continue;
    const pathspecs = previous === file ? [file] : [previous, file];
    changes.push({ file, lines: changedLines(run([...diff, "--unified=0", "--", ...pathspecs])) });
  }
  return changes;
}

export function combinedCoverage(report: Record<string, BranchReport>, changes: SourceChange[]) {
  const files = new Map(
    Object.entries(report).map(([file, entry]) => [relative(process.cwd(), file).replaceAll("\\", "/"), entry]),
  );
  const score: Score = { passed: 0, total: 0 };
  for (const { file, lines } of changes) {
    if (lines.length === 0) continue;
    const entry = files.get(file);
    if (!entry) throw new Error(`F5 coverage report is missing ${file}.`);
    const branch = branchScore(entry, lines);
    score.passed += branch.passed;
    score.total += branch.total;
  }
  return score;
}

export function printScore(
  rule: string,
  name: string,
  { passed, total }: Score,
  write: (line: string) => void = writeStdout,
) {
  if (total === 0) {
    write(`${rule} ${name}: no eligible items in the diff.\n`);
    return;
  }
  const percent = (100 * passed) / total;
  write(`${rule} ${name}: ${percent.toFixed(2)}% (${passed}/${total}), minimum ${minimum}%.\n`);
  if (percent < minimum) process.exitCode = 1;
}

export function testedRevision(read: (args: string[]) => string = git) {
  const head = read(["rev-parse", "--verify", "HEAD"]).trim();
  if (read(["status", "--porcelain"]).trim())
    throw new Error("Commit or stash changes before scoring this revision.");
  return head;
}

function readUtf8(path: string, encoding: "utf8") {
  return readFileSync(path, encoding);
}
export function report<T>(file: string, schema: z.ZodType<T>, name: string, read: ReadText = readUtf8) {
  const contents: unknown = JSON.parse(read(file, "utf8"));
  const parsed = schema.safeParse(contents);
  if (!parsed.success) throw new Error(`Invalid ${name} report at ${file}.`);
  return parsed.data;
}

export function toolVersions(read: ReadText = readUtf8) {
  const parsed = manifest.safeParse(JSON.parse(read("package.json", "utf8")));
  if (!parsed.success) throw new Error("Invalid package manifest for tool versions.");
  const { engines, devDependencies } = parsed.data;
  const version = (name: string) => devDependencies[name] ?? "unknown";
  return `Node ${engines.node} (running ${process.version}), pnpm ${engines.pnpm}, TypeScript ${version("typescript")}, Vitest ${version("vitest")}, Stryker ${version("@stryker-mutator/core")}`;
}

export function testCount(mutation: MutationReport) {
  if (!mutation.testFiles) return "unavailable";
  return Object.values(mutation.testFiles).reduce((count, file) => count + file.tests.length, 0);
}

export function comparisonBase(base: string | undefined, head: string, read: (args: string[]) => string = git) {
  if (!base || base.startsWith("-"))
    throw new Error("Provide a Git base, for example: pnpm verify:local origin/stage");
  try {
    return read(["merge-base", base, head]).trim();
  } catch (cause) {
    throw new Error(`Cannot find a common ancestor for Git base ${base} and ${head}.`, { cause });
  }
}

export function spawnWithInheritedStdio(command: string, args: string[], options: { stdio: "inherit" }) {
  return spawnSync(command, args, options);
}

function runScript(executable: string, prefixArgs: string[], script: string, run: SpawnRunner) {
  const result = run(executable, [...prefixArgs, script], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`pnpm ${script} failed (${result.signal ?? result.status}).`);
}

export function collectReports(
  env: Record<string, string | undefined> = process.env,
  run: SpawnRunner = spawnWithInheritedStdio,
  execPath: string = process.execPath,
) {
  const pnpm = env["npm_execpath"];
  if (!pnpm) throw new Error("Run evidence collection through pnpm verify:local.");
  const nodeScript = /\.[cm]?js$/iu.test(pnpm);
  const executable = nodeScript ? execPath : pnpm;
  const args = nodeScript ? [pnpm, "run"] : ["run"];
  for (const script of [...fastScripts, ...securityScripts, ...reportScripts])
    runScript(executable, args, script, run);
}

export function loadMutation(read: ReadText = readUtf8) {
  return report("reports/mutation/mutation.json", mutationReport, "mutation", read);
}
export function loadCoverage(read: ReadText = readUtf8) {
  return report("coverage/coverage-final.json", coverageReport, "coverage", read);
}
export function formatEnvironment() {
  return `${process.platform} ${process.arch} ${release()}`;
}
export function writeStdout(text: string) {
  process.stdout.write(text);
}

export const defaultSteps = {
  revision: testedRevision,
  comparisonBase,
  collectReports,
  sourceChanges,
  mutationReport: loadMutation,
  coverageReport: loadCoverage,
  toolVersions,
  combinedCoverage,
  testCount,
  environment: formatEnvironment,
  write: writeStdout,
  printScore,
};

export function main(args: string[], steps: typeof defaultSteps) {
  const verify = args[0] === "--verify";
  const head = steps.revision();
  const base = steps.comparisonBase(args[verify ? 1 : 0], head);
  if (verify) {
    steps.collectReports();
    if (steps.revision() !== head) throw new Error("The tested revision changed while collecting reports.");
  }
  const changes = steps.sourceChanges(base, head);
  const mutation = steps.mutationReport();
  const coverage = steps.coverageReport();
  const scored = mutationScore(mutation, changes);
  steps.write(`Revision ${head}\nComparison base ${base}\n`);
  steps.write(`Environment ${steps.environment()}\n`);
  steps.write(`Tool versions ${steps.toolVersions()}\n`);
  steps.write(`Source scope ${changes.map(({ file }) => file).join(", ") || "none"}\n`);
  steps.write("Reports coverage/coverage-final.json, reports/mutation/mutation.json\n");
  steps.write(`Tests ${steps.testCount(mutation)}\n`);
  steps.printScore("F4", "changed-file mutation coverage", scored);
  const statuses = Object.entries(scored.counts).map(([status, count]) => `${status}=${count}`);
  steps.write(`F4 mutant outcomes ${statuses.join(", ")}\n`);
  if (scored.noMutants.length) {
    steps.write(`F4 no mutants ${scored.noMutants.join(", ")} (applicability only; not proof of effectiveness)\n`);
  }
  for (const flag of [...scored.survivors, ...scored.reviewFlags]) steps.write(`F4 review ${flag}\n`);
  steps.printScore("F5", "changed branch coverage", steps.combinedCoverage(coverage, changes));
  steps.write("Manual review required: F6 red/green, F7 chronology, and survivor disposition (PR notes).\n");
}

if (import.meta.main) main(process.argv.slice(2), defaultSteps);
