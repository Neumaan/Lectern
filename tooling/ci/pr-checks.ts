import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { z } from "zod";
import { selectCompatibilitySuites, type ChangedFile } from "./change-selection.ts";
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

function offlineOutcome(env: NodeJS.ProcessEnv): Outcome {
  const violations = offlineEnvironmentViolations(env);
  if (violations.length === 0)
    return { passed: true, report: "Offline CI uses no provider settings or hosted Neon." };
  return { passed: false, report: `Offline CI rejects provider settings: ${violations.join(", ")}.` };
}

function revisionOutcome(env: NodeJS.ProcessEnv): Outcome {
  const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", timeout: 10_000 });
  const { matched, report } = revisionReport(env["HEAD_SHA"] ?? "", head);
  return { passed: matched, report };
}

const git = (args: string[]) =>
  execFileSync("git", args, { encoding: "utf8", timeout: 30_000, maxBuffer: 64 * 1024 * 1024 });

function changedFiles(base: string, head: string): ChangedFile[] {
  const diff = git(["diff", "--name-status", "--no-renames", "-z", base, head]);
  return [...diff.matchAll(/([A-Z])\0([^\0]+)\0/gu)].map(([, status, path = ""]) => ({
    path,
    before: status === "A" ? undefined : git(["show", `${base}:${path}`]),
    after: status === "D" ? undefined : git(["show", `${head}:${path}`]),
  }));
}

function suiteLines(name: string, reasons: string[]) {
  return [
    `${name}: ${reasons.length > 0 ? "selected" : "not selected"}`,
    ...reasons.map((reason) => `- ${reason}`),
  ];
}

function selectOutcome(env: NodeJS.ProcessEnv): Outcome {
  const [base = "", head = ""] = [env["BASE_SHA"], env["HEAD_SHA"]];
  if (!commitSha.safeParse(base).success || !commitSha.safeParse(head).success) {
    return { passed: false, report: "Missing pull request base or head SHA." };
  }
  const mergeBase = git(["merge-base", base, head]).trim();
  const { postgres, api } = selectCompatibilitySuites(changedFiles(mergeBase, head));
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

const commands: Record<string, (env: NodeJS.ProcessEnv) => Outcome> = {
  offline: offlineOutcome,
  nightly: nightlyOutcome,
  revision: revisionOutcome,
  select: selectOutcome,
  verdict: (env) => requiredChecksVerdict(env["NEEDS_JSON"] ?? "{}", env["HEAD_SHA"] ?? "unknown revision"),
};

export function runPrCheck(command: string | undefined, env: NodeJS.ProcessEnv) {
  const check = command === undefined ? undefined : commands[command];
  if (check === undefined) {
    process.stderr.write("Use offline, revision, verdict, select or nightly.\n");
    return 2;
  }
  const { passed, report, outputs = {} } = check(env);
  process.stdout.write(`${report}\n`);
  const summary = env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined) appendFileSync(summary, `${report}\n`);
  const output = env["GITHUB_OUTPUT"];
  const lines = Object.entries(outputs).map(([name, value]) => `${name}=${value}\n`);
  if (output !== undefined && lines.length > 0) appendFileSync(output, lines.join(""));
  return passed ? 0 : 1;
}

if (import.meta.main) process.exitCode = runPrCheck(process.argv[2], process.env);
