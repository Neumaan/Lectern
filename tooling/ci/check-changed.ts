import { execFileSync, spawnSync } from "node:child_process";
import { z } from "zod";

type Step = { label: string; args: string[] };

const scriptFile = /\.(?:[cm]?[jt]s|[jt]sx)$/u;
const formattedFile = /\.(?:astro|cjs|css|cts|html|js|json|jsonc|jsx|md|mdx|mjs|mts|scss|ts|tsx|ya?ml)$/u;
const lintedFile = /\.(?:astro|[cm]?[jt]s|[jt]sx)$/u;

const formatScope = [
  /^(?:tooling|apps|packages|config|tests|\.github)\//u,
  /^(?:playwright\.config\.ts|\.dependency-cruiser\.[^/]+|\.oxfmtrc\.json|\.oxlintrc\.json|\.syncpackrc\.json)$/u,
  /^(?:tsconfig[^/]*\.json|knip\.json|package\.json|pnpm-workspace\.yaml|turbo\.json|sgconfig\.yml)$/u,
];
const lintScope = [
  /^(?:apps|packages|tooling|tests|config)\//u,
  /^(?:playwright\.config\.ts|\.dependency-cruiser\.cjs|\.dependency-cruiser\.test\.ts)$/u,
];
const scanScope = [/^(?:apps|packages|tooling|tests|config)\//u, /^playwright\.config\.ts$/u];
const ruleFile = /^(?:config\/ast-grep\/|sgconfig\.yml$)/u;
const ruleTests: Step = {
  label: "ast-grep rules",
  args: ["node_modules/@ast-grep/cli/ast-grep", "test", "--skip-snapshot-tests"],
};

const inScope = (scope: RegExp[], path: string) => scope.some((pattern) => pattern.test(path));

function pathStep(label: string, command: string[], paths: string[]): Step[] {
  return paths.length === 0 ? [] : [{ label, args: [...command, ...paths.map((path) => `./${path}`)] }];
}

// Vitest reruns every test when a package.json changes. The root one changes test
// dependencies only together with the lockfile, so on its own it selects nothing.
function relatedPaths(touched: string[]) {
  return touched.includes("pnpm-lock.yaml") ? touched : touched.filter((path) => path !== "package.json");
}

export function changedCheckSteps(touched: string[], maxWorkers: number): Step[] {
  const pick = (scope: RegExp[], file: RegExp) =>
    touched.filter((path) => file.test(path) && inScope(scope, path));
  return [
    ...pathStep("format", ["node_modules/oxfmt/bin/oxfmt", "--check"], pick(formatScope, formattedFile)),
    ...pathStep(
      "lint",
      ["node_modules/oxlint/bin/oxlint", "--type-aware", "--deny-warnings"],
      pick(lintScope, lintedFile),
    ),
    ...pathStep("ast-grep", ["node_modules/@ast-grep/cli/ast-grep", "scan"], pick(scanScope, scriptFile)),
    ...(touched.some((path) => ruleFile.test(path)) ? [ruleTests] : []),
    { label: "complexity", args: ["tooling/policy/complexity.ts"] },
    { label: "test policy", args: ["tooling/policy/test-policy.ts"] },
    { label: "tickets", args: ["tooling/policy/tickets.ts"] },
    { label: "UI routes", args: ["config/ui-routes.ts"] },
    ...pathStep(
      "tests",
      [
        "node_modules/vitest/vitest.mjs",
        "related",
        "--run",
        "--passWithNoTests",
        `--maxWorkers=${maxWorkers}`,
        "--testTimeout=30000",
        "--exclude=**/.stryker-tmp/**",
      ],
      relatedPaths(touched),
    ),
  ];
}

const git = (args: string[], cwd = process.cwd()) =>
  execFileSync("git", args, { cwd, encoding: "utf8", timeout: 30_000 });
const nulList = (output: string) => output.split("\0").filter((path) => path.length > 0);

export function touchedPaths(mergeBase: string, cwd = process.cwd()) {
  const changed = nulList(git(["diff", "--name-only", "--no-renames", "--diff-filter=d", "-z", mergeBase], cwd));
  const untracked = nulList(git(["ls-files", "--others", "--exclude-standard", "-z"], cwd));
  return [...new Set([...changed, ...untracked])].sort();
}

const defaultRef = "stage";
const defaultMaxWorkers = 4;
const workerCount = z.coerce.number().int().positive();

export function changedCheckOptions(args: string[]) {
  let maxWorkers = defaultMaxWorkers;
  const refs: string[] = [];
  for (const arg of args) {
    const workers = /^--maxWorkers=(.*)$/u.exec(arg);
    if (workers !== null) {
      const parsed = workerCount.safeParse(workers[1]);
      if (!parsed.success) throw new Error(`--maxWorkers needs a positive whole number, not ${arg}.`);
      maxWorkers = parsed.data;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option ${arg}. Use [ref] [--maxWorkers=N].`);
    } else refs.push(arg);
  }
  if (refs.length > 1) throw new Error(`Give at most one ref, not ${refs.join(" ")}.`);
  return { ref: refs[0] ?? defaultRef, maxWorkers };
}

const stepTimeout = 15 * 60_000;

function runChangedCheck(args: string[]) {
  const { ref, maxWorkers } = changedCheckOptions(args);
  const mergeBase = git(["merge-base", ref, "HEAD"]).trim();
  const touched = touchedPaths(mergeBase);
  process.stdout.write(`Checking ${touched.length} changed paths against ${ref} at ${mergeBase}.\n`);
  const results = changedCheckSteps(touched, maxWorkers).map(({ label, args }) => {
    process.stdout.write(`\n> ${label}\n`);
    const { status } = spawnSync(process.execPath, args, { stdio: "inherit", timeout: stepTimeout });
    return { label, passed: status === 0 };
  });
  const failed = results.filter(({ passed }) => !passed).map(({ label }) => label);
  process.stdout.write(
    failed.length === 0
      ? `\nChanged check passed: ${results.map(({ label }) => label).join(", ")}.\n`
      : `\nChanged check failed: ${failed.join(", ")}.\n`,
  );
  return failed.length === 0 ? 0 : 1;
}

function main(args: string[]) {
  try {
    return runChangedCheck(args);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
