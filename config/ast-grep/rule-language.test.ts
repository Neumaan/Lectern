import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";

const rulesDir = join(import.meta.dirname, "rules");
const sgconfig = join(import.meta.dirname, "../../sgconfig.yml");

/** The rules that do not declare `language: Tsx`, the only grammar `sgconfig.yml` gives a script file. */
function nonTsxRules(rules: readonly { readonly file: string; readonly source: string }[]): string[] {
  return rules.filter(({ source }) => !/^language: Tsx$/mu.test(source)).map(({ file }) => file);
}

test("every rule reads the Tsx grammar, which sgconfig.yml gives .ts, .tsx and JavaScript files", async () => {
  const files = (await readdir(rulesDir)).filter((file) => file.endsWith(".yml"));
  const rules = await Promise.all(
    files.map(async (file) => ({ file, source: await readFile(join(rulesDir, file), "utf8") })),
  );
  expect(files.length).toBeGreaterThan(0);
  expect(nonTsxRules(rules)).toEqual([]);
  expect(await readFile(sgconfig, "utf8")).toContain(
    'languageGlobs:\n  tsx: ["*.ts", "*.mts", "*.cts", "*.js", "*.mjs", "*.cjs", "*.jsx"]\n',
  );
});

test("the language check reports a rule that declares the TypeScript grammar", () => {
  const rule = "id: route-literal\nseverity: error\nlanguage: Tsx\nrule:\n  kind: string\n";
  expect(nonTsxRules([{ file: "route-literal.yml", source: rule }])).toEqual([]);
  expect(
    nonTsxRules([{ file: "route-literal.yml", source: rule.replace("language: Tsx", "language: TypeScript") }]),
  ).toEqual(["route-literal.yml"]);
});
