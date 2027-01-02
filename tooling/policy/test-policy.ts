import { readFileSync } from "node:fs";
import {
  parseSync,
  Visitor,
  type ArrowFunctionExpression,
  type CallExpression,
  type Function as ParsedFunction,
  type Node,
  type Statement,
} from "oxc-parser";
import { repoFiles, scriptFile } from "./complexity.ts";

const testSuffix = /\.(?:test|spec|e2e)\.[cm]?[jt]sx?$/u;
const declaration = /\.d\.[cm]?ts$/u;
const testSupportFile =
  /(?:^|\/)tests\/|-test-helpers\.[cm]?[jt]sx?$|^packages\/billing\/lib\/catalog-types\.ts$/u;
const testCall = /^(?:it|test)(?:\.(?:each|for|concurrent|sequential))*$/u;
const mockCall = /^(?:vi|jest)\.(?:mock|doMock)$|^mock\.module$/u;
const snapshotCall = /\.toMatch(?:Inline|File)?Snapshot$/u;
const assertionCall = /^(?:assert(?:\.|$)|expect\.(?:not\.|resolves\.|rejects\.)?to)/u;
const suppression =
  /(?:@ts-ignore|@ts-expect-error|eslint-disable(?:-next-line|-line)?|oxlint-disable(?:-next-line|-line)?|biome-ignore)\b/u;
const linkedIssue = /#\d+\b|https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[:/?#]\S*)?/iu;
const tautologicalMatcher = /^(?:toBe|toEqual|toStrictEqual)$/u;

type Violation = { rule: string; line: number; message: string };
type Range = { start: number; end: number };

export function missingTests(files: string[]) {
  const tested = new Set(
    files
      .filter((file) => testSuffix.test(file))
      .map((file) =>
        file
          .replace(testSuffix, "")
          .replace(/^(packages\/[^/]+)\/tests\//u, "$1/")
          .replace(/^tests\/playwright\/playwright\.config$/u, "playwright.config"),
      ),
  );
  return files.filter((file) => isExecutable(file) && !tested.has(file.replace(scriptFile, "")));
}

function isExecutable(file: string) {
  return scriptFile.test(file) && !testSuffix.test(file) && !declaration.test(file) && !testSupportFile.test(file);
}

function nameOf(node: Node): string {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression") return `${nameOf(node.object)}.${nameOf(node.property)}`;
  if (node.type === "CallExpression") return nameOf(node.callee);
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  return "";
}

function hasCode(statement: Statement) {
  if (statement.type === "EmptyStatement" || statement.type === "LabeledStatement") return false;
  if (statement.type !== "ExpressionStatement") return true;
  return /^(?:Call|New|Assignment|Update|Await|JSX)/u.test(statement.expression.type);
}

function commentContainsCode(value: string, file: string) {
  const code = value.replace(/^\s*\* ?/gmu, "").trim();
  if (!code || /^@example\b/u.test(code) || /(?:^|\n)@example\b/u.test(code)) return false;
  const parsed = parseSync(file, `function _comment() {\n${code}\n}`, { sourceType: "module" });
  const [wrapper] = parsed.program.body;
  if (parsed.errors.length === 0 && wrapper?.type === "FunctionDeclaration") {
    return wrapper.body?.body.some(hasCode) ?? false;
  }
  const topLevel = parseSync(file, code, { sourceType: "module" });
  return topLevel.errors.length === 0 && topLevel.program.body.some(hasCode);
}

function testBody(node: CallExpression, name: string): Range | undefined {
  if (!testCall.test(name)) return undefined;
  const callback = node.arguments.find(
    (arg): arg is ArrowFunctionExpression | ParsedFunction =>
      arg.type === "ArrowFunctionExpression" || arg.type === "FunctionExpression",
  );
  const body = callback?.body;
  return body ? { start: body.start, end: body.end } : undefined;
}

function literalKey(node: Node | undefined) {
  if (!node) return undefined;
  if (node.type === "Literal") return `${typeof node.value}:${String(node.value)}`;
  if (node.type === "Identifier" && node.name === "undefined") return "undefined:undefined";
  return undefined;
}

function isTautologicalExpect(node: CallExpression) {
  if (node.callee.type !== "MemberExpression" || node.callee.object.type !== "CallExpression") return false;
  if (nameOf(node.callee.object.callee) !== "expect") return false;
  if (!tautologicalMatcher.test(nameOf(node.callee.property))) return false;
  const actual = literalKey(node.callee.object.arguments[0]);
  const expected = literalKey(node.arguments[0]);
  return actual !== undefined && actual !== "boolean:true" && actual === expected;
}

function validSuppression(comment: string) {
  if (!linkedIssue.test(comment)) return false;
  const remaining = comment
    .replace(new RegExp(suppression.source, "gu"), " ")
    .replace(new RegExp(linkedIssue.source, "giu"), " ")
    .replace(/\blint\/\S+/gu, " ");
  const words = remaining
    .split(/\s+/u)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((token) => /\p{L}{2,}/u.test(token));
  return words.length >= 2;
}

function isConstantExpect(node: CallExpression, name: string, firstArgument: Node | undefined) {
  return (
    (name === "expect" && firstArgument?.type === "Literal" && firstArgument.value === true) ||
    isTautologicalExpect(node)
  );
}

function testRanges(
  program: ReturnType<typeof parseSync>["program"],
  report: (rule: string, offset: number, message: string) => void,
) {
  const tests: Range[] = [];
  const assertions: { offset: number; snapshot: boolean }[] = [];
  new Visitor({
    CallExpression(node) {
      const name = nameOf(node.callee);
      const [firstArgument] = node.arguments;
      const body = testBody(node, name);
      if (body) tests.push(body);
      if (assertionCall.test(name)) assertions.push({ offset: node.start, snapshot: snapshotCall.test(name) });
      if (isConstantExpect(node, name, firstArgument)) {
        report("F2", node.start, "Assert a value produced by the behavior under test.");
      }
      if (
        mockCall.test(name) &&
        firstArgument &&
        /^(?:\.{1,2}\/|@(?:acme|slides)\/)/u.test(nameOf(firstArgument))
      ) {
        report("F3", node.start, "Use the real first-party module in the test.");
      }
    },
  }).visit(program);
  return { tests, assertions };
}

function checkAssertions(
  program: ReturnType<typeof parseSync>["program"],
  report: (rule: string, offset: number, message: string) => void,
) {
  const { tests, assertions } = testRanges(program, report);
  for (const { start, end } of tests) {
    const found = assertions.filter(({ offset }) => offset >= start && offset < end);
    if (found.length === 0) report("F2", start, "Test has no behavior assertions.");
    else if (found.every(({ snapshot }) => snapshot)) report("F3", start, "Add an assertion beyond the snapshot.");
  }
}

export function analyze(file: string, source: string) {
  const violations: Violation[] = [];
  const report = (rule: string, offset: number, message: string) => {
    const line = source.slice(0, offset).split(/\r\n|\r|\n/u).length;
    violations.push({ rule, line, message });
  };
  const parsed = parseSync(file, source);
  for (const comment of parsed.comments) {
    if (suppression.test(comment.value) && !validSuppression(comment.value)) {
      report("P1-TYPE-02", comment.start, "Include a linked issue and written reason on suppression comments.");
    }
    if (commentContainsCode(comment.value, file))
      report("C2", comment.start, "Remove disabled code from this comment.");
  }
  if (testSuffix.test(file)) checkAssertions(parsed.program, report);
  return violations;
}

export type PolicyDeps = {
  files?: () => string[];
  read?: (file: string) => string;
  write?: (message: string) => void;
};

export function run(deps: PolicyDeps = {}) {
  const files = (deps.files ?? repoFiles)();
  const read = deps.read ?? ((file: string) => readFileSync(file, "utf8"));
  const write = deps.write ?? ((message: string) => process.stderr.write(message));
  let exitCode = 0;
  for (const file of missingTests(files)) {
    write(`${file}:1: F1 error: Add the matching test file.\n`);
    exitCode = 1;
  }
  for (const file of files.filter((path) => scriptFile.test(path) && !path.endsWith(".astro"))) {
    const violations = analyze(file, read(file));
    for (const { rule, line, message } of violations) {
      write(`${file}:${line}: ${rule} error: ${message}\n`);
      exitCode = 1;
    }
  }
  return exitCode;
}

if (import.meta.main) process.exitCode = run();
