import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const maxFileLines = 300;
export const scriptFile = /\.(?:[cm]?[jt]s|[jt]sx|astro)$/iu;
const otherSourceFile = /\.(?:css|scss|html|sh|ps1|sql|jsonc?|ya?ml)$/iu;
const generatedDirectory = /(?:^|\/)(?:node_modules|dist|coverage|vendor|\.astro|\.turbo)(?:\/|$)/u;
const lockfile = /(?:^|\/)(?:pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json)$/u;
const ruleIds = new Map([
  ["complexity", "A1 error"],
  ["max-lines-per-function", "A3 error"],
  ["max-depth", "A5 error"],
  ["max-params", "A6 warning"],
  ["no-unreachable", "C4 error"],
  ["no-constant-condition", "C4 error"],
  ["no-constant-binary-expression", "C4 error"],
  ["no-console", "C5 error"],
  ["no-debugger", "C5 error"],
  ["no-restricted-globals", "C5 error"],
]);
const biomeRuleIds = new Map([
  ["noExcessiveCognitiveComplexity", "A2 error"],
  ["noFocusedTests", "F8 error"],
  ["noSkippedTests", "F8 error"],
]);

export function repoFiles(cwd = process.cwd()) {
  const git = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (git.error) throw git.error;
  if (git.status !== 0) throw new Error(git.stderr.trim());
  return [...new Set(git.stdout.split("\0"))].filter((file) => isSourceFile(file, cwd));
}

export function isSourceFile(file: string, cwd = process.cwd()) {
  return (
    (scriptFile.test(file) || otherSourceFile.test(file) || file === ".husky/pre-push") &&
    !generatedDirectory.test(file) &&
    !lockfile.test(file) &&
    lstatSync(`${cwd}/${file}`, { throwIfNoEntry: false })?.isFile() === true
  );
}

export function checkFileLength(file: string) {
  const source = readFileSync(file, "utf8");
  const lines = source === "" ? 0 : source.replace(/(?:\r\n|\r|\n)$/u, "").split(/\r\n|\r|\n/u).length;
  if (lines <= maxFileLines) return true;
  process.stderr.write(`${file}:${maxFileLines + 1}:1: A4 error: ${lines} lines, maximum ${maxFileLines}\n`);
  return false;
}

export function* batches(files: string[]) {
  let batch: string[] = [];
  let size = 0;
  for (const file of files) {
    const cost = Buffer.byteLength(file) + 4;
    if (size + cost > 8_000 && batch.length > 0) {
      yield batch;
      batch = [];
      size = 0;
    }
    batch.push(`./${file}`);
    size += cost;
  }
  if (batch.length > 0) yield batch;
}

export function labelOxlint(output: string) {
  return output.replace(/eslint\(([^)]+)\)/gu, (label, rule: string) => ruleIds.get(rule) ?? label);
}

export function labelBiome(output: string) {
  return output.replace(/lint\/\w+\/(\w+)/gu, (label, rule: string) => {
    const ruleId = biomeRuleIds.get(rule);
    return ruleId ? `${ruleId} (${rule})` : label;
  });
}

export function runAnalyzer(entry: string, args: string[], label: (output: string) => string) {
  const bin = fileURLToPath(new URL(entry, import.meta.url));
  const result = spawnSync(process.execPath, [bin, ...args], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  process.stdout.write(label(result.stdout));
  process.stderr.write(label(result.stderr));
  return result.status === 0;
}

export function checkCode(files: string[], run: typeof runAnalyzer = runAnalyzer) {
  const oxlintConfig = fileURLToPath(new URL("./complexity.oxlint.json", import.meta.url));
  const biomeConfig = fileURLToPath(new URL("./complexity.biome.json", import.meta.url));
  let passed = true;
  for (const batch of batches(files)) {
    const oxlintArgs = ["--config", oxlintConfig, "--deny-warnings", "--format", "unix", ...batch];
    const biomeArgs = ["lint", "--config-path", biomeConfig, "--max-diagnostics=none", ...batch];
    if (!run("../../node_modules/oxlint/bin/oxlint", oxlintArgs, labelOxlint)) passed = false;
    if (!run("../../node_modules/@biomejs/biome/bin/biome", biomeArgs, labelBiome)) passed = false;
  }
  return passed;
}

if (import.meta.main) {
  const files = repoFiles();
  const lengthsPassed = files.map(checkFileLength).every(Boolean);
  const codePassed = checkCode(files.filter((file) => scriptFile.test(file)));
  if (!lengthsPassed || !codePassed) process.exitCode = 1;
}
