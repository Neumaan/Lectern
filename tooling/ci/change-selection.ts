export type ChangedFile = { path: string; before?: string | undefined; after?: string | undefined };

export const openApiBaselinePath = "docs/api/openapi-internal-baseline.json";

type Rule = { label: string; matches: (file: ChangedFile) => boolean };

const under =
  (...prefixes: string[]) =>
  ({ path }: ChangedFile) =>
    prefixes.some((prefix) => path === prefix || path.startsWith(prefix));
const sourceFile = /\.(?:[cm]?[jt]s|[jt]sx|sql|ya?ml)$/u;
const contains =
  (pattern: RegExp) =>
  ({ path, before, after }: ChangedFile) =>
    sourceFile.test(path) && [before, after].some((content) => content !== undefined && pattern.test(content));

const manifest = /(?:^|\/)(?:package\.json|pnpm-workspace\.yaml|pnpm-lock\.yaml)$/u;
const databasePackage =
  /(?<![\w@/.-])(?:@types\/pg|@electric-sql\/pglite|@acme\/db|drizzle-(?:orm|kit)|pg(?:-[a-z]+)*|pgpass|postgres-[a-z]+)(?=[@:"'\s(),]|$)/mu;

function databaseLines(content: string | undefined) {
  return (content ?? "")
    .split(/\r?\n/u)
    .filter((line) => databasePackage.test(line))
    .sort();
}

const databaseDependency = ({ path, before, after }: ChangedFile) =>
  manifest.test(path) && databaseLines(before).join("\n") !== databaseLines(after).join("\n");

const postgresRules: Rule[] = [
  { label: "migration", matches: under("packages/db/migrations/", "packages/db/tests/fixtures/migrations/") },
  { label: "database code", matches: under("packages/db/") },
  {
    label: "test infrastructure",
    matches: under(
      "tooling/db/",
      "tests/fakes/pglite-pool.ts",
      "tests/fakes/stalled-postgres.ts",
      "tooling/ci/change-selection.ts",
      ".github/workflows/",
    ),
  },
  { label: "database dependency", matches: databaseDependency },
  {
    label: "configuration",
    matches: (file) =>
      under("packages/config/")(file) ||
      contains(/\b(?:[A-Z]+_)?DATABASE_URL\b|\bDB_[A-Z_]+(?:_MS|_CONNECTIONS)\b/u)(file),
  },
  { label: "tenant isolation", matches: contains(/\btenant_id\b|\bROW LEVEL SECURITY\b/u) },
  { label: "persistence", matches: contains(/\bfrom\s+["']@acme\/db["']|\bimport\(\s*["']@acme\/db["']/u) },
];

const apiRules: Rule[] = [
  { label: "API service", matches: under("apps/api/") },
  {
    label: "API contract",
    matches: under("packages/api-contract/", "packages/config/", "tooling/openapi/", openApiBaselinePath),
  },
];

function reasons(files: readonly ChangedFile[], rules: Rule[]) {
  return files.flatMap((file) => {
    const rule = rules.find(({ matches }) => matches(file));
    return rule === undefined ? [] : [`${rule.label}: ${file.path}`];
  });
}

export function selectCompatibilitySuites(files: readonly ChangedFile[]) {
  const relevant = files.filter(({ path }) => !path.endsWith(".md"));
  return { postgres: reasons(relevant, postgresRules), api: reasons(relevant, apiRules) };
}
