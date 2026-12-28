import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { z } from "zod";
import { openApiBaselinePath, selectCompatibilitySuites, type ChangedFile } from "./change-selection.ts";
import { nightlyDecision, workflowRunsSchema } from "./nightly.ts";

const needsSchema = z.record(z.string(), z.object({ result: z.string() }));

export function requiredChecksVerdict(needsJson: string, revision: string) {
  const results = Object.entries(needsSchema.parse(JSON.parse(needsJson)))
    .map(([job, { result }]) => ({ job, result }))
    .sort((left, right) => left.job.localeCompare(right.job));
  const passed = results.length > 0 && results.every(({ result }) => result === "success");
  const heading = `Required checks ${passed ? "passed" : "failed"} for ${revision}.`;
  return { passed, report: [heading, ...results.map(({ job, result }) => `- ${job}: ${result}`)].join("\n") };
}

const providerSetting =
  /^(?:VITE_|PUBLIC_)?(?:CLERK|INFISICAL|CLOUDFLARE|CF|RENDER|NEON|R2|SENTRY|BREVO|POSTHOG|LANGFUSE|UPSTASH|DODO)_|^(?:AUTH_MODE|READINESS_TOKEN)$/u;
const hostedNeon = /\.neon\.tech\b/iu;
const hostedEnvironment = /^(?:staging|production)$/u;

export function offlineEnvironmentViolations(env: Record<string, string | undefined>) {
  const violations = Object.entries(env)
    .filter(([name, value]) => providerSetting.test(name) || hostedNeon.test(value ?? ""))
    .map(([name]) => name);
  if (hostedEnvironment.test(env["APP_ENVIRONMENT"] ?? "")) violations.push("APP_ENVIRONMENT");
  return violations.sort();
}

const commitSha = z.string().regex(/^(?!0+$)(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);

export function revisionReport(expected: string, checkedOut: string) {
  if (!commitSha.safeParse(expected).success) return { matched: false, report: "Missing pull request head SHA." };
  const actual = checkedOut.trim();
  if (actual !== expected) {
    return { matched: false, report: `Checked out ${actual}, expected pull request head ${expected}.` };
  }
  return { matched: true, report: `Tested revision ${expected}.` };
}

type Outcome = { passed: boolean; report: string; outputs?: Record<string, string> };
type CheckContext = { cwd: string; write: (line: string) => void };

function offlineOutcome(env: NodeJS.ProcessEnv): Outcome {
  const violations = offlineEnvironmentViolations(env);
  if (violations.length === 0)
    return { passed: true, report: "Offline CI uses no provider settings or hosted Neon." };
  return { passed: false, report: `Offline CI rejects provider settings: ${violations.join(", ")}.` };
}

function revisionOutcome(env: NodeJS.ProcessEnv, _args: string[], cwd: string): Outcome {
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8", timeout: 10_000 });
  const { matched, report } = revisionReport(env["HEAD_SHA"] ?? "", head);
  return { passed: matched, report };
}

const git = (cwd: string, args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", timeout: 30_000, maxBuffer: 64 * 1024 * 1024 });

function changedFiles(cwd: string, base: string, head: string): ChangedFile[] {
  const diff = git(cwd, ["diff", "--name-status", "--no-renames", "-z", base, head]);
  return [...diff.matchAll(/([A-Z])\0([^\0]+)\0/gu)].map(([, status, path = ""]) => ({
    path,
    before: status === "A" ? undefined : git(cwd, ["show", `${base}:${path}`]),
    after: status === "D" ? undefined : git(cwd, ["show", `${head}:${path}`]),
  }));
}

function suiteLines(name: string, reasons: string[]) {
  return [
    `${name}: ${reasons.length > 0 ? "selected" : "not selected"}`,
    ...reasons.map((reason) => `- ${reason}`),
  ];
}

function selectOutcome(env: NodeJS.ProcessEnv, _args: string[], cwd: string): Outcome {
  const [base = "", head = ""] = [env["BASE_SHA"], env["HEAD_SHA"]];
  if (!commitSha.safeParse(base).success || !commitSha.safeParse(head).success) {
    return { passed: false, report: "Missing pull request base or head SHA." };
  }
  const mergeBase = git(cwd, ["merge-base", base, head]).trim();
  const { postgres, api } = selectCompatibilitySuites(changedFiles(cwd, mergeBase, head));
  const report = [
    `Compatibility selection for ${head} against ${mergeBase}.`,
    ...suiteLines("Postgres 18", postgres),
    ...suiteLines("API changes", api),
  ].join("\n");
  return {
    passed: true,
    report,
    outputs: { postgres: String(postgres.length > 0), api: String(api.length > 0) },
  };
}

const sizeLimit = 400;

function changedLineCounts(cwd: string, mergeBase: string) {
  const numstat = git(cwd, ["diff", "--numstat", "--no-renames", "-z", mergeBase, "HEAD"]);
  return [...numstat.matchAll(/(\d+|-)\t(\d+|-)\t([^\0]+)\0/gu)].map(
    ([, added = "", deleted = "", path = ""]) => ({
      path,
      lines: (Number(added) || 0) + (Number(deleted) || 0),
    }),
  );
}

function generatedPaths(cwd: string, paths: string[]) {
  const attributes = execFileSync("git", ["check-attr", "-z", "--stdin", "linguist-generated"], {
    cwd,
    encoding: "utf8",
    input: paths.map((path) => `${path}\0`).join(""),
    timeout: 30_000,
  });
  const marked = [...attributes.matchAll(/([^\0]+)\0linguist-generated\0([^\0]*)\0/gu)]
    .filter(([, , value]) => value === "set" || value === "true")
    .map(([, path = ""]) => path);
  return new Set([
    ...marked,
    ...paths.filter((path) => path === "pnpm-lock.yaml" || path === openApiBaselinePath),
  ]);
}

function sizeOutcome(_env: NodeJS.ProcessEnv, [ref = "stage"]: string[], cwd: string): Outcome {
  const mergeBase = git(cwd, ["merge-base", ref, "HEAD"]).trim();
  const changed = changedLineCounts(cwd, mergeBase);
  const generated = generatedPaths(
    cwd,
    changed.map(({ path }) => path),
  );
  const files = changed
    .filter(({ path }) => !generated.has(path))
    .sort((left, right) => right.lines - left.lines || left.path.localeCompare(right.path));
  const total = files.reduce((sum, { lines }) => sum + lines, 0);
  const report = [
    `Changed lines against ${ref} at ${mergeBase}: ${total} of ${sizeLimit} allowed.`,
    ...(files.length > 0
      ? ["Largest files:", ...files.slice(0, 10).map(({ path, lines }) => `- ${path}: ${lines}`)]
      : []),
    ...(generated.size > 0 ? [`Generated files left out: ${[...generated].sort().join(", ")}.`] : []),
  ].join("\n");
  return { passed: total <= sizeLimit, report };
}

function nightlyOutcome(env: NodeJS.ProcessEnv): Outcome {
  const revision = env["HEAD_SHA"] ?? "";
  if (!commitSha.safeParse(revision).success) return { passed: false, report: "Missing nightly revision." };
  const history = workflowRunsSchema.parse(JSON.parse(readFileSync(env["HISTORY_FILE"] ?? "", "utf8")));
  const { run, report } = nightlyDecision({
    event: env["EVENT_NAME"] ?? "",
    revision,
    currentRunId: Number(env["RUN_ID"]),
    runs: history.workflow_runs,
    now: new Date(),
  });
  return { passed: true, report, outputs: { run: String(run) } };
}

const commands: Record<string, (env: NodeJS.ProcessEnv, args: string[], cwd: string) => Outcome> = {
  offline: offlineOutcome,
  nightly: nightlyOutcome,
  revision: revisionOutcome,
  select: selectOutcome,
  size: sizeOutcome,
  verdict: (env) => requiredChecksVerdict(env["NEEDS_JSON"] ?? "{}", env["HEAD_SHA"] ?? "unknown revision"),
};

export function runPrCheck(
  command: string | undefined,
  env: NodeJS.ProcessEnv,
  args: string[] = [],
  context: CheckContext = { cwd: process.cwd(), write: (line) => process.stdout.write(line) },
) {
  const check = command === undefined ? undefined : commands[command];
  if (check === undefined) {
    process.stderr.write("Use offline, revision, verdict, select, size or nightly.\n");
    return 2;
  }
  const { passed, report, outputs = {} } = check(env, args, context.cwd);
  context.write(`${report}\n`);
  const summary = env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined) appendFileSync(summary, `${report}\n`);
  const output = env["GITHUB_OUTPUT"];
  const lines = Object.entries(outputs).map(([name, value]) => `${name}=${value}\n`);
  if (output !== undefined && lines.length > 0) appendFileSync(output, lines.join(""));
  return passed ? 0 : 1;
}

if (import.meta.main) process.exitCode = runPrCheck(process.argv[2], process.env, process.argv.slice(3));
