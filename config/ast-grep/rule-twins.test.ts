import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";

const rulesDir = join(import.meta.dirname, "rules");

/** The comment that marks a Tsx twin, after its `id` line, and why jscpd must skip it. */
function twinHeader(rule: string): string[] {
  return [
    "# jscpd:ignore-start",
    `# One ast-grep rule reads one language, so this rule repeats ${rule}.yml for .tsx files.`,
    "# Sharing one body needs `utilDirs` in sgconfig.yml, which an owner must approve",
    "# (.scratch/phase-5-environments-ci-and-staging/issues/23-share-ast-grep-rule-bodies.md).",
    "# config/ast-grep/rule-twins.test.ts fails if this file stops matching its twin.",
  ];
}

/** The Tsx twin a TypeScript rule must have: the same rule with its own id and language. */
function expectedTwin(rule: string, source: string): string {
  const [idLine, ...body] = source.trimEnd().split("\n");
  if (idLine !== `id: ${rule}`) throw new Error(`${rule}.yml must start with its id.`);
  const tsxBody = body.map((line) => (line === "language: TypeScript" ? "language: Tsx" : line));
  return [`id: ${rule}-tsx`, ...twinHeader(rule), ...tsxBody, "# jscpd:ignore-end", ""].join("\n");
}

/** The rules whose Tsx twin repeats them, which the jscpd markers show. */
async function twinRules(): Promise<string[]> {
  const twins = (await readdir(rulesDir)).filter((file) => file.endsWith("-tsx.yml"));
  const sources = await Promise.all(twins.map(async (file) => readFile(join(rulesDir, file), "utf8")));
  return twins
    .filter((_file, index) => sources[index]?.includes("# jscpd:ignore-start"))
    .map((file) => file.replace(/-tsx\.yml$/u, ""));
}

test("every Tsx twin repeats its TypeScript rule with only the id and language changed", async () => {
  const rules = await twinRules();
  expect(rules).toEqual([
    "brand-literal",
    "duration-constant-outside-config",
    "hard-coded-locale",
    "literal-integration-budget",
    "route-literal",
    "safe-fetch-budget",
  ]);
  for (const rule of rules) {
    const source = await readFile(join(rulesDir, `${rule}.yml`), "utf8");
    const twin = await readFile(join(rulesDir, `${rule}-tsx.yml`), "utf8");
    expect({ rule, twin }).toEqual({ rule, twin: expectedTwin(rule, source) });
  }
});

test("a twin that drifts from its TypeScript rule no longer matches", () => {
  const source = "id: route-literal\nseverity: error\nlanguage: TypeScript\nrule:\n  kind: string\n";
  const twin = expectedTwin("route-literal", source);
  expect(twin.split("\n").slice(0, 2)).toEqual(["id: route-literal-tsx", "# jscpd:ignore-start"]);
  expect(twin).toContain("\nlanguage: Tsx\nrule:\n  kind: string\n# jscpd:ignore-end\n");
  expect(twin).not.toBe(expectedTwin("route-literal", source.replace("kind: string", "kind: template_string")));
  expect(() => expectedTwin("brand-literal", source)).toThrow("brand-literal.yml must start with its id.");
});
