import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { z } from "zod";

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

type Outcome = { passed: boolean; report: string };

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

const commands: Record<string, (env: NodeJS.ProcessEnv) => Outcome> = {
  offline: offlineOutcome,
  revision: revisionOutcome,
  verdict: (env) => requiredChecksVerdict(env["NEEDS_JSON"] ?? "{}", env["HEAD_SHA"] ?? "unknown revision"),
};

export function runPrCheck(command: string | undefined, env: NodeJS.ProcessEnv) {
  const check = command === undefined ? undefined : commands[command];
  if (check === undefined) {
    process.stderr.write("Use offline, revision or verdict.\n");
    return 2;
  }
  const { passed, report } = check(env);
  process.stdout.write(`${report}\n`);
  const summary = env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined) appendFileSync(summary, `${report}\n`);
  return passed ? 0 : 1;
}

if (import.meta.main) process.exitCode = runPrCheck(process.argv[2], process.env);
