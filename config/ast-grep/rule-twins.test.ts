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

type TwinPair = { readonly rule: string; readonly source: string; readonly twin: string };

/** The rules whose Tsx twin differs from the twin its TypeScript rule calls for. */
function driftedTwins(pairs: readonly TwinPair[]): string[] {
  return pairs.filter(({ rule, source, twin }) => twin !== expectedTwin(rule, source)).map(({ rule }) => rule);
}

/** The rules whose Tsx twin repeats them, which the jscpd markers show, with both files' text. */
async function twinPairs(): Promise<TwinPair[]> {
  const twins = (await readdir(rulesDir)).filter((file) => file.endsWith("-tsx.yml"));
  const pairs = await Promise.all(
    twins.map(async (file) => {
      const rule = file.replace(/-tsx\.yml$/u, "");
      const twin = await readFile(join(rulesDir, file), "utf8");
      const source = twin.includes("# jscpd:ignore-start")
        ? await readFile(join(rulesDir, `${rule}.yml`), "utf8")
        : "";
      return { rule, source, twin };
    }),
  );
  return pairs.filter(({ source }) => source !== "");
}

test("every Tsx twin repeats its TypeScript rule with only the id and language changed", async () => {
  const pairs = await twinPairs();
  expect(pairs.map(({ rule }) => rule)).toEqual([
    "brand-literal",
    "duration-constant-outside-config",
    "hard-coded-locale",
    "literal-integration-budget",
    "route-literal",
    "safe-fetch-budget",
  ]);
  expect(driftedTwins(pairs)).toEqual([]);
});

test("the twin comparison reports a twin whose body drifts from its TypeScript rule", () => {
  const source = "id: route-literal\nseverity: error\nlanguage: TypeScript\nrule:\n  kind: string\n";
  const twin = expectedTwin("route-literal", source);
  expect(twin.split("\n").slice(0, 2)).toEqual(["id: route-literal-tsx", "# jscpd:ignore-start"]);
  expect(twin).toContain("\nlanguage: Tsx\nrule:\n  kind: string\n# jscpd:ignore-end\n");
  const drifted = twin.replace("kind: string", "kind: template_string");
  expect(driftedTwins([{ rule: "route-literal", source, twin }])).toEqual([]);
  expect(driftedTwins([{ rule: "route-literal", source, twin: drifted }])).toEqual(["route-literal"]);
  expect(
    driftedTwins([{ rule: "route-literal", source, twin: twin.replace("language: Tsx", "language: TypeScript") }]),
  ).toEqual(["route-literal"]);
  expect(() => expectedTwin("brand-literal", source)).toThrow("brand-literal.yml must start with its id.");
});
