import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { release } from "node:os";
import { relative } from "node:path";
import { z } from "zod";

type Lines = { start: number; end: number };
type SourceChange = { file: string; lines: Lines[] };
type Score = { passed: number; total: number };

const position = z.object({ line: z.number().optional() });
const positions = z.object({ start: position, end: position });
const branch = z.object({ loc: positions, locations: z.array(positions), type: z.string().optional() });
const coverageReport = z.record(
  z.string(),
  z.object({
    branchMap: z.record(z.string(), branch),
    b: z.record(z.string(), z.array(z.number().nonnegative())),
  }),
);
const mutationStatus = z.enum([
  "Killed",
  "Timeout",
  "Survived",
  "NoCoverage",
  "CompileError",
  "RuntimeError",
  "Ignored",
]);
const mutationReport = z.object({
  files: z.record(z.string(), z.object({ mutants: z.array(z.object({ status: mutationStatus })) })),
  testFiles: z.record(z.string(), z.object({ tests: z.array(z.unknown()) })).optional(),
});
const manifest = z.object({
  engines: z.object({ node: z.string(), pnpm: z.string() }),
  devDependencies: z.record(z.string(), z.string()),
});
type Positions = z.infer<typeof positions>;
type Branch = z.infer<typeof branch>;
type BranchReport = z.infer<typeof coverageReport>[string];
type MutationReport = z.infer<typeof mutationReport>;

const minimum = 90;
const changedSource = /^(?:(?:apps|packages|tooling|config)\/.*\.[cm]?[jt]sx?|playwright\.(?:config|setup)\.ts)$/u;
const excluded =
  /(?:^|\/)(?:node_modules|dist|coverage|vendor|\.astro|\.turbo)\/|\.(?:d|test|spec|e2e)\.[cm]?[jt]sx?$/u;

export function changedLines(patch: string) {
  const ranges: Lines[] = [];
  for (const match of patch.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gmu)) {
    const start = Number(match[1]);
    const count = Number(match[2] ?? 1);
    if (count > 0) ranges.push({ start, end: start + count - 1 });
  }
  return ranges;
}

export function mutationScore(report: MutationReport, changes: SourceChange[]) {
  const counts = {
    Killed: 0,
    Timeout: 0,
    Survived: 0,
    NoCoverage: 0,
    CompileError: 0,
    RuntimeError: 0,
    Ignored: 0,
  };
  const survivors: string[] = [];
  const noMutants: string[] = [];
  for (const { file } of changes) {
    const mutants = report.files[file]?.mutants;
    if (!mutants) {
      noMutants.push(file);
      continue;
    }
    for (const { status } of mutants) {
      counts[status] += 1;
      if (status === "Survived" || status === "NoCoverage") survivors.push(`${file}: ${status}`);
    }
  }
  const passed = counts.Killed + counts.Timeout;
  return { passed, total: passed + counts.Survived + counts.NoCoverage, survivors, noMutants, counts };
}

function intersects(changes: Lines[], start: number | undefined, end: number | undefined) {
  if (start === undefined || end === undefined) return false;
  return changes.some((line) => line.start <= end && line.end >= start);
}

function changedArm(branch: Branch, location: Positions, changes: Lines[]) {
  const start = branch.loc.start.line;
  const firstArm = branch.locations[0]?.start.line ?? start;
  if (intersects(changes, start, firstArm)) return true;
  const end = location.end.line;
  if (branch.type === "if" && location.start.line === start && end === branch.loc.end.line) {
    const alternate = branch.locations[1]?.start.line;
    return intersects(changes, start, alternate === undefined ? end : alternate - 1);
  }
  return intersects(changes, location.start.line, end);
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

function git(args: string[]) {
  const result = spawnSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || `git ${args[0]} failed.`);
  return result.stdout;
}

function sourceChanges(mergeBase: string, head: string) {
  const diff = ["diff", "--no-ext-diff", "--find-renames", "--diff-filter=AMR", mergeBase, head];
  const entries = git([...diff, "--name-status", "-z"]).split("\0");
  const changes: SourceChange[] = [];
  for (let index = 0; index < entries.length - 1;) {
    const status = entries[index++];
    const previous = entries[index++];
    const file = status?.startsWith("R") ? entries[index++] : previous;
    if (!previous || !file) throw new Error("Git returned an incomplete source diff entry.");
    if (!changedSource.test(file) || excluded.test(file)) continue;
    const pathspecs = previous === file ? [file] : [previous, file];
    changes.push({ file, lines: changedLines(git([...diff, "--unified=0", "--", ...pathspecs])) });
  }
  return changes;
}

function combinedCoverage(report: Record<string, BranchReport>, changes: SourceChange[]) {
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

function printScore(rule: string, name: string, { passed, total }: Score) {
  if (total === 0) {
    process.stdout.write(`${rule} ${name}: no eligible items in the diff.\n`);
    return;
  }
  const percent = (100 * passed) / total;
  process.stdout.write(`${rule} ${name}: ${percent.toFixed(2)}% (${passed}/${total}), minimum ${minimum}%.\n`);
  if (percent < minimum) process.exitCode = 1;
}

function testedRevision() {
  const head = git(["rev-parse", "--verify", "HEAD"]).trim();
  if (git(["status", "--porcelain"]).trim())
    throw new Error("Commit or stash changes before scoring this revision.");
  return head;
}

function report<T>(file: string, schema: z.ZodType<T>, name: string) {
  const contents: unknown = JSON.parse(readFileSync(file, "utf8"));
  const parsed = schema.safeParse(contents);
  if (!parsed.success) throw new Error(`Invalid ${name} report at ${file}.`);
  return parsed.data;
}

function toolVersions() {
  const parsed = manifest.safeParse(JSON.parse(readFileSync("package.json", "utf8")));
  if (!parsed.success) throw new Error("Invalid package manifest for tool versions.");
  const { engines, devDependencies } = parsed.data;
  const version = (name: string) => devDependencies[name] ?? "unknown";
  return `Node ${engines.node} (running ${process.version}), pnpm ${engines.pnpm}, TypeScript ${version("typescript")}, Vitest ${version("vitest")}, Stryker ${version("@stryker-mutator/core")}`;
}

function testCount(mutation: MutationReport) {
  if (!mutation.testFiles) return "unavailable";
  return Object.values(mutation.testFiles).reduce((count, file) => count + file.tests.length, 0);
}

function comparisonBase(base: string | undefined, head: string) {
  if (!base || base.startsWith("-"))
    throw new Error("Provide a Git base, for example: pnpm verify:local origin/stage");
  try {
    return git(["merge-base", base, head]).trim();
  } catch (cause) {
    throw new Error(`Cannot find a common ancestor for Git base ${base} and ${head}.`, { cause });
  }
}

function collectReports() {
  const pnpm = process.env["npm_execpath"];
  if (!pnpm) throw new Error("Run evidence collection through pnpm verify:local.");
  const nodeScript = /\.[cm]?js$/iu.test(pnpm);
  const executable = nodeScript ? process.execPath : pnpm;
  const args = nodeScript ? [pnpm, "run"] : ["run"];
  for (const script of ["quality", "knip", "test:coverage", "test:mutation", "test:e2e", "test:ui"]) {
    const run = spawnSync(executable, [...args, script], { stdio: "inherit" });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`pnpm ${script} failed (${run.signal ?? run.status}).`);
  }
}

function main(args: string[]) {
  const verify = args[0] === "--verify";
  const head = testedRevision();
  const base = comparisonBase(args[verify ? 1 : 0], head);
  if (verify) {
    collectReports();
    if (testedRevision() !== head) throw new Error("The tested revision changed while collecting reports.");
  }
  const changes = sourceChanges(base, head);
  const mutation = report("reports/mutation/mutation.json", mutationReport, "mutation");
  const coverage = report("coverage/coverage-final.json", coverageReport, "coverage");
  const scored = mutationScore(mutation, changes);
  process.stdout.write(`Revision ${head}\nComparison base ${base}\n`);
  process.stdout.write(`Environment ${process.platform} ${process.arch} ${release()}\n`);
  process.stdout.write(`Tool versions ${toolVersions()}\n`);
  process.stdout.write(`Source scope ${changes.map(({ file }) => file).join(", ") || "none"}\n`);
  process.stdout.write("Reports coverage/coverage-final.json, reports/mutation/mutation.json\n");
  process.stdout.write(`Tests ${testCount(mutation)}\n`);
  printScore("F4", "changed-file mutation coverage", scored);
  const statuses = Object.entries(scored.counts).map(([status, count]) => `${status}=${count}`);
  process.stdout.write(`F4 mutant outcomes ${statuses.join(", ")}\n`);
  if (scored.noMutants.length) {
    process.stdout.write(
      `F4 no mutants ${scored.noMutants.join(", ")} (applicability only; not proof of effectiveness)\n`,
    );
  }
  for (const survivor of scored.survivors) process.stdout.write(`F4 review ${survivor}\n`);
  printScore("F5", "changed branch coverage", combinedCoverage(coverage, changes));
}

if (import.meta.main) main(process.argv.slice(2));
